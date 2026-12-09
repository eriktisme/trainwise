import { describe, expect, it } from 'vitest'

import { isAnswered, type Match } from '../domain/match'
import type { PlannedDay, PlannedWorkout } from '../domain/workout'
import { explainActivity } from './explain-activity'
import { matchActivities } from './match-activities'
import type { AthletesMatches, StoredActivityToMatch } from './ports'

// A Wednesday morning in UTC, so Monday has ended everywhere and Tuesday has not.
const NOW = new Date('2027-01-06T09:00:00Z')

const easyRun = (
  id: string,
  date: string,
  minutes = 45,
  movedFrom: string | null = null
): PlannedWorkout => ({
  id,
  date,
  movedFrom,
  sport: 'running',
  seconds: minutes * 60,
  trainingLoad: 40,
  steps: [
    {
      kind: 'steady',
      seconds: minutes * 60,
      pace: { low: 330, high: 370 },
      power: null,
      heartRate: { low: 130, high: 150 },
      trainingLoad: 40,
    },
  ],
})

const run = (
  id: string,
  day: string,
  minutes = 45,
  sport: StoredActivityToMatch['sport'] = 'running'
): StoredActivityToMatch => ({
  id,
  sport,
  day,
  seconds: minutes * 60,
  distanceMeters: minutes * 170,
  averageHeartRate: 140,
  averagePower: null,
  trainingLoad: 42,
  intervals: null,
  match: null,
})

const inMemory = (
  days: readonly PlannedDay[],
  stored: readonly StoredActivityToMatch[]
) => {
  const activities = new Map(stored.map((each) => [each.id, each]))
  const missed = new Map<string, string>()
  const rematched: string[] = []
  const store = (id: string, match: Match) => {
    const activity = activities.get(id)
    if (activity !== undefined) activities.set(id, { ...activity, match })
  }
  const matches: AthletesMatches = {
    lock: async () => {},
    answer: async (id, match) => store(id, match),
    rematch: async (from, until) => {
      rematched.push(`${from}..${until}`)
    },
    activitiesOn: async (from, until) =>
      [...activities.values()].filter(
        (each) => each.day >= from && each.day <= until
      ),
    activity: async (id) => activities.get(id) ?? null,
    answeredWorkouts: async (from, until) =>
      new Set(
        [...activities.values()].flatMap(({ match }) =>
          match?.status === 'replaced' &&
          match.workoutDate >= from &&
          match.workoutDate <= until
            ? [match.workoutId]
            : []
        )
      ),
    doneAs: async (workoutId) =>
      [...activities.values()].find(
        ({ match }) =>
          match !== null &&
          'workoutId' in match &&
          match.workoutId === workoutId
      )?.id ?? null,
    save: async (next) => {
      let changed = 0
      for (const [id, match] of next) {
        if (isAnswered(activities.get(id)?.match ?? null)) continue
        changed += 1
        store(id, match)
      }
      return changed
    },
    markMissed: async (from, until, workouts) => {
      for (const [id, date] of missed)
        if (date >= from && date <= until) missed.delete(id)
      for (const workout of workouts)
        missed.set(workout.workoutId, workout.date)
    },
    unmarkMissed: async (workoutId) => {
      missed.delete(workoutId)
    },
  }
  const workoutsPlanned = async (from: string, until: string) =>
    days.filter((day) => day.date >= from && day.date <= until)
  return {
    match: (at = NOW, timeZone: string | null = null) =>
      matchActivities({ matches, workoutsPlanned, now: () => at, timeZone }),
    explain: (explanation: Parameters<typeof explainActivity>[1]) =>
      explainActivity({ matches, workoutsPlanned }, explanation),
    matchOf: (id: string): Match | null => activities.get(id)?.match ?? null,
    add: (activity: StoredActivityToMatch) => {
      activities.set(activity.id, activity)
    },
    missed,
    rematched,
  }
}

const MONDAY = '2027-01-04'
const TUESDAY = '2027-01-05'

describe('matching Activities to Workouts', () => {
  it('files a run on the day of a planned run as that Workout, and compares them', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [run('a-monday', MONDAY, 50)]
    )

    await athlete.match()

    expect(athlete.matchOf('a-monday')).toMatchObject({
      status: 'matched',
      workoutId: 'w-monday',
      comparison: {
        completion: 'completed',
        time: { planned: 2700, done: 3000, verdict: 'over' },
      },
    })
  })

  it('leaves a ride on a run day waiting for the Athlete, and the run missed once the day ends', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [run('a-ride', MONDAY, 60, 'cycling')]
    )

    await athlete.match()

    expect(athlete.matchOf('a-ride')).toEqual({ status: 'unmatched' })
    expect([...athlete.missed.keys()]).toEqual(['w-monday'])
  })

  it('does not call a Workout missed while its day has not ended everywhere', async () => {
    const athlete = inMemory(
      [{ date: TUESDAY, workouts: [easyRun('w-tuesday', TUESDAY)] }],
      []
    )

    await athlete.match()

    expect(athlete.missed.size).toBe(0)
  })

  it('marks a Workout missed once its day has ended where the Athlete is, not everywhere', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      []
    )
    // Tuesday 00:30 in Amsterdam, when Monday has not yet ended in Hawaii.
    const afterMidnight = new Date('2027-01-04T23:30:00Z')

    await athlete.match(afterMidnight)
    expect(athlete.missed.size).toBe(0)

    await athlete.match(afterMidnight, 'Europe/Amsterdam')
    expect([...athlete.missed.keys()]).toEqual(['w-monday'])
  })

  it('takes a Workout back from the missed ones when its Activity arrives late', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      []
    )
    await athlete.match()

    athlete.add(run('a-late', MONDAY))
    await athlete.match()

    expect(athlete.missed.size).toBe(0)
    expect(athlete.matchOf('a-late')).toMatchObject({ workoutId: 'w-monday' })
  })

  it('files a run done on the day its Workout was moved off as that Workout, so the later day does not plan it again', async () => {
    const THURSDAY = '2027-01-07'
    const athlete = inMemory(
      [
        { date: MONDAY, workouts: [] },
        {
          date: THURSDAY,
          workouts: [easyRun('w-moved', THURSDAY, 45, MONDAY)],
        },
      ],
      [run('a-before-the-move', MONDAY)]
    )

    await athlete.match()

    expect(athlete.matchOf('a-before-the-move')).toMatchObject({
      status: 'matched',
      workoutId: 'w-moved',
    })
  })

  it('never overwrites what the Athlete answered', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [{ ...run('a-monday', MONDAY), match: { status: 'not-training' } }]
    )

    await athlete.match()

    expect(athlete.matchOf('a-monday')).toEqual({ status: 'not-training' })
  })

  it('files mobility as extra without asking, since no Workout is ever mobility', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [] }],
      [run('a-yoga', MONDAY, 30, 'mobility')]
    )

    await athlete.match()

    expect(athlete.matchOf('a-yoga')).toEqual({ status: 'extra' })
  })

  it('leaves an Activity on a day no Season Plan covers alone', async () => {
    const athlete = inMemory(
      [{ date: TUESDAY, workouts: [] }],
      [run('a-history', MONDAY)]
    )

    await athlete.match()

    expect(athlete.matchOf('a-history')).toBeNull()
  })
})

describe("the Athlete's answer to an unmatched Activity", () => {
  const waiting = () =>
    inMemory(
      [
        { date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] },
        { date: TUESDAY, workouts: [] },
      ],
      [
        {
          ...run('a-ride', TUESDAY, 60, 'cycling'),
          match: { status: 'unmatched' },
        },
      ]
    )

  it('files it as done in place of a Workout, which is then not missed', async () => {
    const athlete = waiting()
    athlete.missed.set('w-monday', MONDAY)

    const answer = await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-monday',
    })

    expect(answer).toEqual({ status: 'accepted' })
    expect(athlete.matchOf('a-ride')).toMatchObject({
      status: 'replaced',
      workoutId: 'w-monday',
    })
    expect(athlete.missed.size).toBe(0)
  })

  it('files it as extra, or as not training, and may be changed', async () => {
    const athlete = waiting()

    await athlete.explain({ activityId: 'a-ride', answer: 'extra' })
    const changed = await athlete.explain({
      activityId: 'a-ride',
      answer: 'not-training',
    })

    expect(changed).toEqual({ status: 'accepted' })
    expect(athlete.matchOf('a-ride')).toEqual({ status: 'not-training' })
  })

  it('asks for the day of a Workout it no longer stands in for to be matched again', async () => {
    const athlete = waiting()
    await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-monday',
    })

    await athlete.explain({ activityId: 'a-ride', answer: 'extra' })

    expect(athlete.rematched).toEqual([`${MONDAY}..${MONDAY}`])
  })

  it('is refused for an Activity matched without asking', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [run('a-monday', MONDAY)]
    )
    await athlete.match()

    const answer = await athlete.explain({
      activityId: 'a-monday',
      answer: 'extra',
    })

    expect(answer).toMatchObject({ reason: 'activity not waiting' })
  })

  it('is refused for an Activity the Athlete does not have', async () => {
    const answer = await waiting().explain({
      activityId: 'a-unknown',
      answer: 'extra',
    })

    expect(answer).toMatchObject({ reason: 'activity not found' })
  })

  it('is refused for a Workout more than a week away', async () => {
    const far = '2027-01-20'
    const athlete = inMemory(
      [
        { date: TUESDAY, workouts: [] },
        { date: far, workouts: [easyRun('w-far', far)] },
      ],
      [
        {
          ...run('a-ride', TUESDAY, 60, 'cycling'),
          match: { status: 'unmatched' },
        },
      ]
    )

    const answer = await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-far',
    })

    expect(answer).toMatchObject({ reason: 'workout not found' })
  })

  it('is refused for a Workout another Activity already counts as', async () => {
    const athlete = waiting()
    athlete.add(run('a-monday', MONDAY))
    await athlete.match()

    const answer = await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-monday',
    })

    expect(answer).toMatchObject({ reason: 'workout already done' })
  })
})
