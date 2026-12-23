import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  closeWeeks,
  draftSeasonPlan,
  offerMoreAvailability,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  AVAILABILITY,
  command,
  daysFrom,
  halfMarathon,
  sendCommands,
  seasonPlanVersionsOf,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let worker: Connection

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

const asAthlete = <T>(userId: string, work: (a: AthleteScope) => Promise<T>) =>
  worker.asUser(userId, async (user) => work(await signIn(user)))

// Few enough hours that the plan fills them all.
const HOURS = 3

const run = (on: string, trainingLoad: number) => ({
  id: uuidv7(),
  sport: 'running' as const,
  name: 'Run',
  startedAt: new Date(`${on}T07:00:00Z`),
  durationSeconds: 3600,
  distanceMeters: null,
  averageHeartRate: null,
  averagePower: null,
  trainingLoad: Math.round(trainingLoad),
})

/*
 * An approved Season Plan after four weeks of running, then the plan's
 * first two whole Weeks each done at 150% of their planned load. Matching
 * closes them on the Tuesday after, when it offers more Availability.
 * Those Weeks lie ahead, so `at` stands in for that Tuesday.
 */
const twoWeeksOverPlan = (userId: string) =>
  asAthlete(userId, async (athlete) => {
    await setAvailability(athlete, { ...AVAILABILITY, hoursPerWeek: HOURS })
    await recordActivities(
      athlete,
      Array.from({ length: 28 }, (_, i) => run(daysFrom(today(), -1 - i), 60))
    )
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    const plan = uuidv7()
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    const weekday = (new Date(`${today()}T00:00:00Z`).getUTCDay() + 6) % 7
    // Today itself on a Monday, whose Week the plan starts whole.
    const first = daysFrom(today(), (7 - weekday) % 7)
    for (const monday of [first, daysFrom(first, 7)]) {
      const load = (
        await workoutsPlannedBetween(athlete, monday, daysFrom(monday, 6))
      )
        .flatMap(({ workouts }) => workouts)
        .reduce((sum, { trainingLoad }) => sum + (trainingLoad ?? 0), 0)
      await recordActivities(athlete, [run(daysFrom(monday, 1), 1.5 * load)])
    }
    const at = new Date(`${daysFrom(first, 15)}T12:00:00Z`)
    const closed = await closeWeeks(athlete, at)
    return {
      at,
      closed,
      offered: await offerMoreAvailability(athlete, closed, at),
    }
  })

const update = async (userId: string): Promise<UpdatePage> => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  expect(response.status).toBe(200)
  return UpdatePage.parse(await response.json())
}

// The offer the Update shows: its Insight, pointing at its Proposal, and how many hours it raises to.
const offerIn = (page: UpdatePage) => {
  const insight = page.insights?.find(
    ({ kind }) => kind === 'more-availability'
  )
  const proposal = page.proposals?.find(
    ({ id }) => id === insight?.suggests?.id
  )
  const to = proposal?.reasons.find(({ code }) => code === 'more-availability')
    ?.params.to
  return { insight, proposal, to }
}

describe('more Availability after two Weeks well over plan', () => {
  it('raises the hours once accepted, and plans the season for them', async () => {
    const { offered } = await twoWeeksOverPlan('user_more_hours_accepted')
    const { insight, proposal, to } = offerIn(
      await update('user_more_hours_accepted')
    )

    const [answer] = await sendCommands(
      environment,
      clerk,
      'user_more_hours_accepted',
      [command('approveProposal', { id: proposal?.id ?? '' })]
    )
    // Made before accepting, on a phone that was offline until now.
    await sendCommands(
      environment,
      clerk,
      'user_more_hours_accepted',
      [
        {
          ...command('setAvailability', {
            ...AVAILABILITY,
            hoursPerWeek: HOURS,
          }),
          createdAt: new Date(Date.now() - 60 * 60_000).toISOString(),
        },
      ],
      { sessionId: 'sess_other_phone' }
    )
    const after = await update('user_more_hours_accepted')
    const versions = await seasonPlanVersionsOf(
      ownerUrl,
      'user_more_hours_accepted'
    )

    expect(offered).toEqual({ status: 'drafted' })
    expect(insight?.suggests).toEqual({ kind: 'proposal', id: proposal?.id })
    expect(to).toBeGreaterThan(HOURS)
    expect(answer?.status).toBe('accepted')
    expect(after.availability?.hoursPerWeek).toBe(to)
    expect(offerIn(after).insight).toBeUndefined()
    // The whole season drafted again for the new hours, waiting for the Athlete.
    expect(versions.at(-1)?.engine_input.availability.hoursPerWeek).toBe(to)
  })

  it('leaves the plan and hours as they are once declined, and is not offered again for the same Weeks', async () => {
    const { at, closed } = await twoWeeksOverPlan('user_more_hours_declined')
    const { proposal } = offerIn(await update('user_more_hours_declined'))

    await sendCommands(environment, clerk, 'user_more_hours_declined', [
      command('declineProposal', { id: proposal?.id ?? '' }),
    ])
    const again = await asAthlete('user_more_hours_declined', (athlete) =>
      offerMoreAvailability(athlete, closed, at)
    )
    // A week on, those Weeks are history, which is never offered for.
    const later = await asAthlete('user_more_hours_declined', (athlete) =>
      offerMoreAvailability(
        athlete,
        closed,
        new Date(at.getTime() + 7 * 86_400_000)
      )
    )
    const after = await update('user_more_hours_declined')

    expect(proposal).toBeDefined()
    expect(again).toEqual({ status: 'offered already' })
    expect(later).toEqual({ status: 'no week just judged' })
    expect(after.availability?.hoursPerWeek).toBe(HOURS)
    expect(offerIn(after).insight).toBeUndefined()
    expect(after.proposals).toEqual([])
  })
})
