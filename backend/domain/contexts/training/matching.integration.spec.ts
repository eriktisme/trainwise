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
  explainActivity,
  missedWorkoutsOf,
  noteMissedWorkout,
  type PlannedWorkout,
  recordActivities,
  updatePositionOf,
  workoutDoneOn,
} from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { onFixedWeekday } from '@/tests/weekdays'

import { postgresAthletesMatches } from './adapters/matches-postgres'
import { postgresAthletesQuestions } from './adapters/questions-postgres'
import { matchActivities } from './app/match-activities'

const USER = 'user_synthetic_matching'
const DAY_MS = 24 * 60 * 60 * 1000

let connection: Connection
let ownerUrl: string
// A second, so an answer can be given while a run holds the first.
let other: Connection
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
      questions: postgresAthletesQuestions(athlete),
      workoutsPlanned: (from, until) =>
        workoutsPlannedBetween(athlete, from, until),
      now: () => new Date(Date.parse(`${second.date}T00:00:00Z`) + 2 * DAY_MS),
      timeZone: null,
      asks: async () => true,
      reviews: { ask: async () => {}, askAgain: async () => {} },
    },
    { from: first.date, until: second.date }
  )

// The messages training recorded about a Workout, for planning to answer its Week.
const announced = async (workout: PlannedWorkout) =>
  (
    await asOwner(
      ownerUrl,
      `select type from outbox.messages where payload->>'workoutId' = $1 order by created_at, id`,
      [workout.id]
    )
  ).map(({ type }) => type)

const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
  connection.asUser(USER, async (user) => work(await signIn(user)))

onFixedWeekday()

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  const { workerUrl } = database
  ownerUrl = database.ownerUrl
  connection = await connect(workerUrl)
  other = await connect(workerUrl)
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
  await other.close()
})

describe("a Synthetic Athlete's Workouts", () => {
  it('match the Activities done as them, which the next Update brings with their Match', async () => {
    const { changes, missed, done } = await asAthlete(async (athlete) => {
      const before = await updatePositionOf(athlete)
      await recordActivities(athlete, [doneAs(first)])
      await matchAfterBoth(athlete)
      // As planning answers a Missed Workout it skips without a Proposal.
      await noteMissedWorkout(athlete, second.id, [
        { code: 'skipped', params: { why: 'no-room' } },
      ])
      return {
        changes: await activityChangesAfter(athlete, before, 100),
        missed: await missedWorkoutsOf(athlete),
        // What sending to the watch reads before it changes the Athlete's today.
        done: [
          await workoutDoneOn(athlete, first.date),
          await workoutDoneOn(athlete, second.date),
        ],
      }
    })

    expect(changes.changed.map((activity) => activity.match)).toEqual([
      expect.objectContaining({
        status: 'matched',
        workoutId: first.id,
        comparison: expect.objectContaining({ completion: 'completed' }),
      }),
    ])
    expect(
      missed.find(({ workoutId }) => workoutId === second.id)
    ).toMatchObject({
      reasons: [{ code: 'skipped', params: { why: 'no-room' } }],
    })
    expect(missed.map((workout) => workout.workoutId)).not.toContain(first.id)
    expect(done).toEqual([true, second.date === first.date])
    expect(await announced(second)).toEqual(['workout missed'])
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
    expect(await announced(second)).toEqual([
      'workout missed',
      'workout no longer missed',
    ])
  })

  it('wait for each other, an answer and a run, and a run never overwrites an answer', async () => {
    const ride = {
      ...doneAs(first),
      sport: 'cycling' as const,
      name: 'Not planned',
    }
    await asAthlete(async (athlete) => {
      await recordActivities(athlete, [ride])
      await matchAfterBoth(athlete)
    })
    let read: () => void = () => {}
    const hasRead = new Promise<void>((resolve) => (read = resolve))
    let release: () => void = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    // A run that has read the Activity as Unmatched, held until the answer is under way.
    const run = asAthlete(async (athlete) => {
      const matches = postgresAthletesMatches(athlete)
      return matchActivities(
        {
          matches: {
            ...matches,
            activitiesOn: async (from, until) => {
              const stored = await matches.activitiesOn(from, until)
              read()
              await released
              return stored
            },
          },
          questions: postgresAthletesQuestions(athlete),
          workoutsPlanned: (from, until) =>
            workoutsPlannedBetween(athlete, from, until),
          now: () =>
            new Date(Date.parse(`${second.date}T00:00:00Z`) + 2 * DAY_MS),
          timeZone: null,
          asks: async () => true,
          reviews: { ask: async () => {}, askAgain: async () => {} },
        },
        { from: first.date, until: second.date }
      )
    })
    await hasRead
    let answered = false
    const answer = other
      .asUser(USER, async (user) => {
        const athlete = await signIn(user)
        return explainActivity(
          athlete,
          { activityId: ride.id, answer: 'extra' },
          (from, until) => workoutsPlannedBetween(athlete, from, until)
        )
      })
      .then((outcome) => {
        answered = true
        return outcome
      })
    await new Promise((resolve) => setTimeout(resolve, 300))
    const answeredWhileRunning = answered
    release()
    await run
    await answer
    // Whichever commits last, a stored answer is never replaced by a run.
    const stored = await asAthlete(async (athlete) => {
      const matches = postgresAthletesMatches(athlete)
      await matches.save(new Map([[ride.id, { status: 'unmatched' }]]))
      return matches.activity(ride.id)
    })

    expect(answeredWhileRunning).toBe(false)
    expect(stored?.match).toEqual({ status: 'extra' })
  })
})

describe('answering a question', () => {
  it('keeps the same answer given twice, and none once the question was withdrawn meanwhile', async () => {
    const { twice, withdrawn, stored } = await asAthlete(async (athlete) => {
      const kept = doneAs(first)
      const raced = doneAs(first)
      await recordActivities(athlete, [kept, raced])
      const questions = postgresAthletesQuestions(athlete)
      await questions.ask(
        [kept, raced].map(({ id }) => ({
          activityId: id,
          reasons: ['cut-short'],
          expiresOn: '2099-01-01',
        }))
      )
      // As matching withdraws it between reading the question and answering it.
      await questions.withdraw([raced.id])
      return {
        twice: [
          await questions.answer(kept.id, 'on-purpose', null),
          await questions.answer(kept.id, 'on-purpose', null),
        ],
        withdrawn: await questions.answer(raced.id, 'too-tired', null),
        stored: await questions.find(raced.id),
      }
    })

    expect(twice).toEqual([true, true])
    expect(withdrawn).toBe(false)
    expect(stored).toMatchObject({ withdrawn: true, answer: null })
  })
})
