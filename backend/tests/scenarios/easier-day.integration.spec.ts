import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { keepTimeZone, signIn } from '@/domain/contexts/athletes'
import {
  currentSeasonPlanOf,
  keyedWorkoutsOf,
  todayOf,
  workoutIdOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { matchActivities, recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { testClockHeaders } from '@/domain/platform/test-clock'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import {
  command,
  currentVersionOf,
  goEasierOn,
  sendCommands,
} from '@/tests/season-plans'
import { onEveryWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
  worker = await connect(workerUrl)
})

afterAll(async () => {
  await worker.close()
})

// Today, eased for Readiness, and its hard or long Workout's ID and minutes.
const goEasierMorning = (userId: string, connection = worker) =>
  connection.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await keepTimeZone(athlete, 'UTC')
    const today = await todayOf(athlete)
    await goEasierOn(athlete, today)
    const current = await currentSeasonPlanOf(athlete)
    if (current === null) throw new Error('No Season Plan was approved.')
    const hardOrLong = keyedWorkoutsOf(current.plan).find(
      ({ workout }) =>
        workout.date === today &&
        (workout.kind === 'hard' || workout.kind === 'long')
    )
    if (hardOrLong === undefined)
      throw new Error('Today holds no hard or long Workout to ease.')
    return {
      today,
      workoutId: workoutIdOf(athlete.athleteId, hardOrLong.key),
      minutes:
        hardOrLong.workout.kind === 'goal-event'
          ? 0
          : hardOrLong.workout.minutes,
    }
  })

const updateOf = async (userId: string) =>
  UpdatePage.parse(
    await (
      await fetch(`${environment.services.api?.url}/v1/updates`, {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
          ...testClockHeaders(),
        },
      })
    ).json()
  )

const answer = (
  userId: string,
  name: 'approveProposal' | 'declineProposal',
  id: string
) => sendCommands(environment, clerk, userId, [command(name, { id })])

// Today's planned Training Load, from the current Season Plan.
const loadOn = (userId: string, today: string) =>
  worker.asUser(userId, async (user) => {
    const current = await currentSeasonPlanOf(await signIn(user))
    if (current === null) throw new Error('No Season Plan was approved.')
    return keyedWorkoutsOf(current.plan)
      .map(({ workout }) => workout)
      .filter(({ date }) => date === today)
      .reduce(
        (sum, w) => sum + (w.kind === 'goal-event' ? 0 : w.trainingLoad),
        0
      )
  })

describe('an easier day when Readiness is low', () => {
  it('reaches the phone as one Proposal that changes nothing until approved, and approving sends the easier Workout to the watch', async () => {
    const { today, workoutId } = await goEasierMorning('user_goes_easier')
    const before = await currentVersionOf(ownerUrl, 'user_goes_easier')
    const planned = await loadOn('user_goes_easier', today)

    const first = await updateOf('user_goes_easier')
    const again = await updateOf('user_goes_easier')
    const unchanged = await currentVersionOf(ownerUrl, 'user_goes_easier')
    const [proposal] = first.proposals ?? []

    expect(first.readiness?.judgement).toBe('go-easier')
    expect(proposal?.reasons.map(({ code }) => code)).toEqual(
      expect.arrayContaining(['readiness', 'far-off', 'easier-day'])
    )
    expect(proposal?.changes.map(({ before: was }) => was)).toContain(workoutId)
    expect(again.proposals?.map(({ id }) => id)).toEqual([proposal?.id])
    expect(unchanged).toBe(before)

    const deliveries = () =>
      asOwner(
        ownerUrl,
        `select 1 from outbox.messages m join athletes.athletes a on a.id = m.athlete_id
         where a.user_id = 'user_goes_easier' and m.type = 'deliver workouts'`
      )
    const sentBefore = (await deliveries()).length
    await answer('user_goes_easier', 'approveProposal', proposal?.id ?? '')

    expect(await currentVersionOf(ownerUrl, 'user_goes_easier')).not.toBe(
      before
    )
    expect(await loadOn('user_goes_easier', today)).toBeLessThan(planned)
    expect((await deliveries()).length).toBe(sentBefore + 1)
  })

  it('leaves the Workout as planned when declined, and is withdrawn once an Activity carries out today’s Workout', async () => {
    await goEasierMorning('user_declines_easier')
    const done = await goEasierMorning('user_runs_anyway')
    const declined = (await updateOf('user_declines_easier')).proposals ?? []
    const before = await currentVersionOf(ownerUrl, 'user_declines_easier')
    const offered = (await updateOf('user_runs_anyway')).proposals ?? []

    await answer(
      'user_declines_easier',
      'declineProposal',
      declined[0]?.id ?? ''
    )
    await worker.asUser('user_runs_anyway', async (user) => {
      const athlete = await signIn(user)
      await recordActivities(athlete, [
        {
          id: uuidv7(),
          sport: 'running',
          name: 'Run as planned',
          startedAt: new Date(`${done.today}T00:00:00Z`),
          durationSeconds: done.minutes * 60,
          distanceMeters: 10_000,
          averageHeartRate: 150,
          averagePower: null,
          trainingLoad: 60,
        },
      ])
      await matchActivities(
        athlete,
        (from, until) => workoutsPlannedBetween(athlete, from, until),
        'UTC',
        { from: done.today, until: done.today }
      )
    })

    expect(declined).toHaveLength(1)
    expect(offered).toHaveLength(1)
    expect((await updateOf('user_declines_easier')).proposals).toEqual([])
    expect(await currentVersionOf(ownerUrl, 'user_declines_easier')).toBe(
      before
    )
    expect((await updateOf('user_runs_anyway')).proposals).toEqual([])
    expect(
      await answer('user_runs_anyway', 'approveProposal', offered[0]?.id ?? '')
    ).toMatchObject([{ status: 'refused', reason: 'proposal moved on' }])
  })

  it('is offered on every weekday, a Season Plan started on a Sunday included', async () => {
    await onEveryWeekday(async (days) => {
      const userId = `user_goes_easier_in_${days}_days`
      // One connection each, since a connection holds one transaction at a time.
      const connection = await connect(workerUrl)
      try {
        const { workoutId } = await goEasierMorning(userId, connection)
        const [proposal] = (await updateOf(userId)).proposals ?? []
        expect(proposal?.changes.map(({ before }) => before)).toContain(
          workoutId
        )
      } finally {
        await connection.close()
      }
    })
  })
})
