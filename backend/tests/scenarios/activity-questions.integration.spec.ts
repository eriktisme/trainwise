import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
  painProposalIdOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import {
  matchActivities,
  type PlannedWorkout,
  recordActivities,
} from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const USER = 'user_answers_a_question'
const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let workout: PlannedWorkout
const cutShort = uuidv7()
const asPlanned = uuidv7()

const asAthlete = <T>(
  work: (athlete: Awaited<ReturnType<typeof signIn>>) => Promise<T>
) => worker.asUser(USER, async (user) => work(await signIn(user)))

// Matched as the jobs Worker does once the watch syncs.
const match = () =>
  asAthlete((athlete) =>
    matchActivities(
      athlete,
      (from, until) => workoutsPlannedBetween(athlete, from, until),
      null,
      { from: workout.date, until: workout.date }
    )
  )

const update = async () => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(USER)}` },
  })
  return UpdatePage.parse(await response.json())
}

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  worker = await connect((await migratedDatabase(environment)).workerUrl)
  workout = await asAthlete(async (athlete) => {
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    const [first] = (await workoutsPlannedBetween(athlete, today(), inDays(7)))
      .flatMap((day) => day.workouts)
      .filter(({ sport, seconds }) => sport === 'running' && seconds !== null)
    if (first === undefined) throw new Error('No run in the first week.')
    return first
  })
  const seconds = workout.seconds ?? 0
  const done = (id: string, share: number) => ({
    id,
    sport: 'running' as const,
    name: 'Run',
    startedAt: new Date(`${workout.date}T07:00:00Z`),
    durationSeconds: Math.round(seconds * share),
    distanceMeters: null,
    averageHeartRate: null,
    averagePower: null,
    trainingLoad: workout.trainingLoad ?? 0,
  })
  // Only the one closest in time can be the Workout; the other is a second run that day.
  await asAthlete((athlete) =>
    recordActivities(athlete, [done(cutShort, 0.6), done(asPlanned, 1.9)])
  )
})

afterAll(async () => {
  await worker.close()
})

describe('a question about an Activity', () => {
  it('is asked once, about the Activity cut short, and reaches the phone on it', async () => {
    const first = await match()
    const again = await match()
    const { activities } = await update()

    expect([first.asked, again.asked]).toEqual([1, 0])
    expect(
      activities.changed.find(({ id }) => id === cutShort)?.question
    ).toEqual({
      reasons: ['cut-short'],
      expiresOn: expect.any(String),
      answer: null,
    })
  })

  it('answered "it hurt", leads to the Proposal reporting that pain does', async () => {
    const pain = uuidv7()

    const answers = await sendCommands(environment, clerk, USER, [
      command('answerActivityQuestion', {
        activityId: cutShort,
        answer: 'it-hurt',
        pain: {
          id: pain,
          area: 'knee',
          severity: 'severe',
          changesMovement: false,
        },
      }),
    ])
    const { activities, proposals } = await update()

    expect(answers).toMatchObject([{ status: 'accepted' }])
    expect(
      activities.changed.find(({ id }) => id === cutShort)?.question?.answer
    ).toBe('it-hurt')
    expect(proposals?.map(({ id }) => id)).toEqual([painProposalIdOf(pain)])
  })

  it('is refused for an Activity nothing was asked about', async () => {
    const answers = await sendCommands(environment, clerk, USER, [
      command('answerActivityQuestion', {
        activityId: asPlanned,
        answer: 'on-purpose',
      }),
    ])

    expect(answers).toMatchObject([
      { status: 'refused', reason: 'question not waiting' },
    ])
  })
})
