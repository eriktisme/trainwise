import type { PlannedExercise, PlannedWeek } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { addDays } from './days'
import { phase, week, workout } from './fixtures'
import {
  daysOf,
  describeShares,
  doneSeconds,
  loadShares,
  seasonPlace,
  weekOfToday,
  weeksOf,
} from './week'

const NOTHING = {
  done: new Set<string>(),
  missed: new Map(),
  waiting: [],
}

// One Week as the Week view gets it, alone in its Phase.
const alone = (
  planned: PlannedWeek,
  exerciseLists: readonly (readonly PlannedExercise[])[] = []
) => {
  const [only] = weeksOf(
    [
      {
        kind: 'base',
        startsOn: planned.startsOn,
        endsOn: addDays(planned.startsOn, 6),
        weeks: [planned],
      },
    ],
    exerciseLists
  )
  if (only === undefined) throw new Error('A week expected.')
  return only
}
const SEASON = { startsOn: '2026-11-30', endsOn: '2027-01-03' }

const weeks = weeksOf([
  phase('base', '2026-11-30', 2),
  phase('build', '2026-12-14', 3),
])

describe('the Week the Week view opens on', () => {
  it('is the one today is in, the first before the season and the last after it', () => {
    expect(weekOfToday(weeks, '2026-12-16')).toBe(2)
    expect(weekOfToday(weeks, '2026-11-01')).toBe(0)
    expect(weekOfToday(weeks, '2027-06-01')).toBe(4)
  })

  it('knows its Phase and its place in it', () => {
    expect(weeks[3]).toMatchObject({ phase: 'Build', number: 2, of: 3 })
  })
})

describe('the season around today', () => {
  it('is over once its last Phase has ended, and not before', () => {
    expect(seasonPlace(SEASON, '2027-01-03')).toBe('during')
    expect(seasonPlace(SEASON, '2027-01-04')).toBe('over')
    expect(seasonPlace(SEASON, '2026-11-29')).toBe('before')
  })
})

describe("a Week's load by Sport", () => {
  it('splits it in whole percent that add up to 100', () => {
    const shares = loadShares([
      workout('2026-12-01', 'running', 50),
      workout('2026-12-02', 'cycling', 50),
      workout('2026-12-03', 'strength', 50),
    ])

    expect(shares.map(({ percent }) => percent)).toEqual([34, 33, 33])
    expect(describeShares(shares)).toBe(
      "Run 34% · Ride 33% · Strength 33% of the week's load."
    )
  })
})

describe("a Week's days", () => {
  it('lists Monday to Sunday, a rest day empty, and says which is today', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')

    const days = daysOf(first, [], '2026-12-01', SEASON, NOTHING)

    expect(days.map(({ weekday }) => weekday)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ])
    expect(days[0]?.workouts).toEqual([])
    expect(days[1]).toMatchObject({
      isToday: true,
      workouts: [{ title: 'Easy run', status: 'today' }],
    })
  })

  it('marks the days before the plan starts as outside it, not as rest', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')

    const days = daysOf(
      first,
      [],
      '2026-12-02',
      {
        ...SEASON,
        startsOn: '2026-12-02',
      },
      NOTHING
    )

    expect(days.map(({ place }) => place).slice(0, 3)).toEqual([
      'before',
      'before',
      'during',
    ])
  })

  it('says a Workout is done once an Activity carried it out, today included', () => {
    const ran = '0193a1b2-0000-7000-8000-0000000000a1'
    const rode = '0193a1b2-0000-7000-8000-0000000000a2'
    const both = week('2026-11-30', [
      workout('2026-12-01', 'running', 45, { id: ran }),
      workout('2026-12-05', 'cycling', 90, { id: rode }),
    ])

    const days = daysOf(alone(both), [], '2026-12-01', SEASON, {
      ...NOTHING,
      done: new Set([ran]),
    })

    expect(days[1]?.workouts[0]?.status).toBe('done')
    expect(days[5]?.workouts[0]?.status).toBeUndefined()
  })

  it('says a Workout is missed once TrainWise marked it, and how it answered, unless an Activity has since carried it out', () => {
    const ran = '0193a1b2-0000-7000-8000-0000000000a1'
    const rode = '0193a1b2-0000-7000-8000-0000000000a2'
    const skipped = { code: 'skipped', params: { why: 'not-made-up' } }
    const both = week('2026-11-30', [
      workout('2026-12-01', 'running', 45, { id: ran }),
      workout('2026-12-05', 'cycling', 90, { id: rode }),
    ])

    const days = daysOf(alone(both), [], '2026-12-07', SEASON, {
      ...NOTHING,
      done: new Set([ran]),
      missed: new Map([
        [ran, [skipped]],
        [rode, [skipped]],
      ]),
    })

    expect(days[1]?.workouts[0]?.status).toBe('done')
    expect(days[1]?.workouts[0]?.missedNote).toBeUndefined()
    expect(days[5]?.workouts[0]?.status).toBe('missed')
    expect(days[5]?.workouts[0]?.missedNote).toMatch(/\S/)
  })

  it('shows an Activity that matched nothing on the day it was done, waiting for an answer', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')
    const lunch = {
      id: '0193a1b2-0000-7000-8000-0000000000c1',
      sport: 'cycling' as const,
      name: 'Lunch ride',
      startedAt: new Date(2026, 11, 3, 12, 10),
      durationSeconds: 5520,
    }

    const days = daysOf(first, [], '2026-12-03', SEASON, {
      ...NOTHING,
      waiting: [lunch],
    })

    expect(days.map(({ waiting }) => waiting.map(({ id }) => id))).toEqual([
      [],
      [],
      [],
      [lunch.id],
      [],
      [],
      [],
    ])
  })

  it("names each Workout's Sport in words, and its sets and Zone", () => {
    const hard = week('2026-11-30', [
      workout('2026-12-02', 'running', 55, {
        kind: 'hard',
        template: 'threshold-run',
        intervals: { repeats: 4, minutes: 8 },
        zone: 4,
      }),
    ])

    const [, , wednesday] = daysOf(
      alone(hard),
      [],
      '2026-12-01',
      SEASON,
      NOTHING
    )

    expect(wednesday?.workouts[0]).toMatchObject({
      title: 'Threshold intervals',
      detail: 'Run · 55 min · 4 × 8 min · Z4',
    })
  })
  it("lists a strength Workout's exercises, with the weight or the reps to leave in reserve", () => {
    const exercise = {
      sets: 3,
      reps: null,
      seconds: null,
      eachSide: false,
      restSeconds: 180,
      kilograms: null,
      repsInReserve: 2,
    }
    const lists: PlannedExercise[][] = [
      [
        { ...exercise, exercise: 'back-squat', reps: 6 },
        {
          ...exercise,
          exercise: 'split-squat',
          reps: 8,
          eachSide: true,
          restSeconds: 90,
          kilograms: 22.5,
          repsInReserve: null,
        },
        {
          ...exercise,
          exercise: 'plank',
          seconds: 40,
          restSeconds: 60,
          repsInReserve: null,
        },
        { ...exercise, exercise: 'leg-press', restSeconds: 0 },
      ],
    ]
    const gym = week('2026-11-30', [
      workout('2026-12-02', 'strength', 45, {
        template: 'strength-endurance',
        exerciseList: 0,
      }),
      workout('2026-12-04', 'strength', 30),
    ])

    const days = daysOf(alone(gym, lists), [], '2026-12-01', SEASON, NOTHING)

    expect(
      days[2]?.workouts[0]?.exercises.map(({ text }) =>
        text.replaceAll('\u00a0', ' ')
      )
    ).toEqual([
      'Back squat · 3 × 6 · 2 reps in reserve · rest 3 min',
      'Split squat · 3 × 8 each side · 22.5 kg · rest 90 s',
      'Plank · 3 × 40 s · rest 1 min',
      'Leg press · 3 sets · 2 reps in reserve',
    ])
    // The Week wraps a narrow line between its parts, so it shows them apart.
    expect(days[2]?.workouts[0]?.exercises[0]?.parts).toHaveLength(4)
    // A wrapped line never parts a number from its unit.
    for (const { text } of days[2]?.workouts[0]?.exercises ?? [])
      expect(text).not.toMatch(/\d (min|s|kg)\b/)
    // A Version from an older API, or drafted before exercises, has none to list.
    expect(days[4]?.workouts[0]?.exercises).toEqual([])
  })

  it('names a bodyweight exercise as a person writes it, its hyphen kept', () => {
    const lists: PlannedExercise[][] = [
      ['push-up', 'single-leg-glute-bridge', 'single-leg-calf-raise'].map(
        (exercise) => ({
          exercise,
          sets: 3,
          reps: 10,
          seconds: null,
          eachSide: false,
          restSeconds: 60,
          kilograms: null,
          repsInReserve: null,
        })
      ),
    ]
    const home = week('2026-11-30', [
      workout('2026-12-02', 'strength', 45, {
        template: 'bodyweight-strength',
        exerciseList: 0,
      }),
    ])

    const [line] =
      daysOf(alone(home, lists), [], '2026-12-01', SEASON, NOTHING)[2]
        ?.workouts ?? []

    for (const { parts } of line?.exercises ?? [])
      expect(parts[0]).toMatch(/^(Push-up|Single-leg )/)
    expect(line?.title).not.toBe('Strength')
  })

  it('keys each exercise line apart, even when an exercise comes twice', () => {
    const squat: PlannedExercise = {
      exercise: 'back-squat',
      sets: 3,
      reps: 6,
      seconds: null,
      eachSide: false,
      restSeconds: 180,
      kilograms: null,
      repsInReserve: 2,
    }
    const gym = week('2026-11-30', [
      workout('2026-12-02', 'strength', 45, { exerciseList: 0 }),
    ])

    const [line] =
      daysOf(alone(gym, [[squat, squat]]), [], '2026-12-01', SEASON, NOTHING)[2]
        ?.workouts ?? []

    expect(new Set(line?.exercises.map(({ key }) => key)).size).toBe(2)
  })
})

describe('the time done in a Week', () => {
  it('counts only Activities from its Monday to its Sunday', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')

    const done = doneSeconds(
      [
        { startedAt: new Date(2026, 10, 29, 20), durationSeconds: 600 },
        { startedAt: new Date(2026, 10, 30, 7), durationSeconds: 1800 },
        { startedAt: new Date(2026, 11, 6, 21), durationSeconds: 3600 },
        { startedAt: new Date(2026, 11, 7, 6), durationSeconds: 900 },
      ],
      first
    )

    expect(done).toBe(5400)
  })
})
