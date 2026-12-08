import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addSyntheticAthlete,
  setAvailability,
  signIn,
} from '@/domain/contexts/athletes'
import {
  approveSeasonPlan,
  draftSeasonPlan,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import {
  activityChangesAfter,
  missedWorkoutsOf,
  type PlannedWorkout,
  recordActivities,
  updatePositionOf,
} from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

import { postgresAthletesMatches } from './adapters/matches-postgres'
import { matchActivities } from './app/match-activities'

const USER = 'user_synthetic_matching'
const DAY_MS = 24 * 60 * 60 * 1000

let connection: Connection
let first: PlannedWorkout
let second: PlannedWorkout

const doneAs = (workout: PlannedWorkout) => ({
  id: uuidv7(),
  sport: workout.sport,
  name: 'Done as planned',
  startedAt: new Date(`${workout.date}T10:00:00Z`),
  durationSeconds: workout.seconds ?? 3600,
  distanceMeters: null,
  averageHeartRate: null,
  averagePower: null,
  trainingLoad: workout.trainingLoad ?? 0,
})

// Matched once the later Workout's day has ended everywhere, as the nightly run would.
const matchAfterBoth = (athlete: AthleteScope) =>
  matchActivities(
    {
      matches: postgresAthletesMatches(athlete),
      workoutsPlanned: (from, until) =>
        workoutsPlannedBetween(athlete, from, until),
      now: () => new Date(Date.parse(`${second.date}T00:00:00Z`) + 2 * DAY_MS),
    },
    { from: first.date, until: second.date }
  )

const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
  connection.asUser(USER, async (user) => work(await signIn(user)))

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
  const today = new Date().toISOString().slice(0, 10)
  const plan = uuidv7()
  const endurance = await connection.asUser(USER, async (user) => {
    const added = await addSyntheticAthlete(user)
    if (added.outcome !== 'added') throw new Error('Not added.')
    const athlete = await signIn(user)
    await setAvailability(athlete, {
      hoursPerWeek: 6,
      preferredDays: [
        { day: 'tuesday', times: ['evening'] },
        { day: 'thursday', times: ['evening'] },
        { day: 'sunday', times: ['morning'] },
      ],
      doubleDays: [],
      gymAccess: false,
    })
    // Recent runs, as seeding gives a Synthetic Athlete, so the engine knows which Sport to plan.
    await recordActivities(
      athlete,
      [3, 6, 10, 13, 17, 20].map((daysAgo) => ({
        id: uuidv7(),
        sport: 'running' as const,
        name: 'Easy run',
        startedAt: new Date(Date.now() - daysAgo * DAY_MS),
        durationSeconds: 2700,
        distanceMeters: 8000,
        averageHeartRate: 140,
        averagePower: null,
        trainingLoad: 40,
      }))
    )
    await draftSeasonPlan(athlete, { id: plan, startsOn: today })
    await approveSeasonPlan(athlete, { id: plan })
    const days = await workoutsPlannedBetween(
      athlete,
      today,
      new Date(Date.now() + 20 * DAY_MS).toISOString().slice(0, 10)
    )
    return days
      .flatMap((day) => day.workouts)
      .filter((workout) => workout.seconds !== null)
  })
  const [one, two] = endurance
  if (one === undefined || two === undefined)
    throw new Error('The plan has fewer than two Workouts in its first weeks.')
  first = one
  second = two
})

afterAll(async () => {
  await connection.close()
})

describe("a Synthetic Athlete's Workouts", () => {
  it('match the Activities done as them, which the next Update brings with their Match', async () => {
    const { changes, missed } = await asAthlete(async (athlete) => {
      const before = await updatePositionOf(athlete)
      await recordActivities(athlete, [doneAs(first)])
      await matchAfterBoth(athlete)
      return {
        changes: await activityChangesAfter(athlete, before, 100),
        missed: await missedWorkoutsOf(athlete),
      }
    })

    expect(changes.changed.map((activity) => activity.match)).toEqual([
      expect.objectContaining({
        status: 'matched',
        workoutId: first.id,
        comparison: expect.objectContaining({ completion: 'completed' }),
      }),
    ])
    expect(missed.map((workout) => workout.workoutId)).toContain(second.id)
    expect(missed.map((workout) => workout.workoutId)).not.toContain(first.id)
  })

  it('are no longer missed once their Activity arrives late, and matching again changes nothing', async () => {
    const { missed, again } = await asAthlete(async (athlete) => {
      await recordActivities(athlete, [doneAs(second)])
      await matchAfterBoth(athlete)
      return {
        missed: await missedWorkoutsOf(athlete),
        again: await matchAfterBoth(athlete),
      }
    })

    expect(missed.map((workout) => workout.workoutId)).not.toContain(second.id)
    expect(again.changed).toBe(0)
  })
})
