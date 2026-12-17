import type { PlannedStep, PlannedWorkout } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  cardShare,
  easyAndHardLine,
  easyTooHard,
  easyWeeks,
  type PlanSteps,
  sharesOf,
  type ZonedActivity,
} from './easy-and-hard'

// A Wednesday, so this week began on Monday 14 December.
const TODAY = new Date(2026, 11, 16, 12)

const STEPS: PlannedStep[] = [
  { kind: 'warm-up', minutes: 10, intensity: 'endurance' },
  { kind: 'work', minutes: 4, intensity: 'threshold' },
  { kind: 'recovery', minutes: 2, intensity: 'recovery' },
  { kind: 'cool-down', minutes: 10, intensity: 'recovery' },
  { kind: 'steady', intensity: 'endurance' },
  { kind: 'steady', intensity: 'a-new-intensity' },
]

const workout = (
  date: string,
  steps: number[],
  extra: Partial<PlannedWorkout> = {}
): PlannedWorkout => ({
  date,
  sport: 'running',
  kind: 'easy',
  template: 'easy-run',
  minutes: 52,
  trainingLoad: 40,
  goalEventId: null,
  intervals: null,
  zone: 2,
  steps,
  ...extra,
})

const planOf = (workouts: PlannedWorkout[]): PlanSteps => ({
  phases: [
    {
      kind: 'base',
      startsOn: '2026-11-02',
      endsOn: '2027-01-31',
      weeks: [
        {
          startsOn: '2026-12-14',
          kind: 'loading',
          trainingLoad: 300,
          minutes: 300,
          workouts,
        },
      ],
    },
  ],
  steps: STEPS,
})

const activity = (
  startedAt: Date,
  easy: number,
  steady = 0,
  hard = 0
): ZonedActivity => ({
  startedAt,
  timeInZones: [
    { seconds: easy, kind: 'easy' },
    { seconds: steady, kind: 'steady' },
    { seconds: hard, kind: 'hard' },
  ],
})

const MINUTE = 60
const HOUR = 3600

describe('the time in zones of each week', () => {
  it("counts each Activity in the week it started in, by the phone's own Monday", () => {
    const weeks = easyWeeks(
      [
        // Sunday night belongs to last week, Monday morning to this one.
        activity(new Date(2026, 11, 13, 23, 30), 40 * MINUTE),
        activity(new Date(2026, 11, 14, 0, 30), 30 * MINUTE, 0, 10 * MINUTE),
        { startedAt: new Date(2026, 11, 15, 7), timeInZones: null },
        { startedAt: new Date(2026, 11, 15, 18), timeInZones: [] },
      ],
      undefined,
      6,
      TODAY
    )

    expect(weeks).toHaveLength(6)
    expect(weeks.at(-2)?.done).toEqual({
      easy: 40 * MINUTE,
      steady: 0,
      hard: 0,
    })
    expect(weeks.at(-1)?.done).toEqual({
      easy: 30 * MINUTE,
      steady: 0,
      hard: 10 * MINUTE,
    })
  })

  it("reads the plan's split from its steps, a set's work repeated and its recovery once fewer", () => {
    const plan = planOf([
      workout('2026-12-15', [0, 1, 2, 3], {
        kind: 'hard',
        minutes: 60,
        intervals: { repeats: 5, minutes: 4 },
      }),
      // A step without minutes is the whole Workout, and an intensity this build does not know counts for nothing.
      workout('2026-12-14', [4, 5]),
    ])

    const week = easyWeeks([], plan, 6, TODAY).at(-1)

    expect(week?.planned).toEqual({
      easy: (10 + 4 * 2 + 10 + 52) * MINUTE,
      steady: 0,
      hard: 5 * 4 * MINUTE,
    })
  })
})

describe("this week's plan", () => {
  const plan = planOf([
    workout('2026-12-14', [4], { id: 'missed-on-monday' }),
    workout('2026-12-15', [0, 1, 2, 3], {
      id: 'intervals-on-tuesday',
      minutes: 60,
      intervals: { repeats: 5, minutes: 4 },
    }),
    workout('2026-12-16', [4], { id: 'easy-today' }),
    workout('2026-12-19', [4], { id: 'long-on-saturday' }),
  ])
  const missed = new Set(['missed-on-monday'])

  it("holds only the Workouts due so far, today's once done, and never a Missed one", () => {
    const before = easyWeeks([], plan, 6, TODAY, missed).at(-1)
    const after = easyWeeks(
      [{ ...activity(TODAY, 50 * MINUTE), workoutId: 'easy-today' }],
      plan,
      6,
      TODAY,
      missed
    ).at(-1)

    expect(before?.planned).toEqual({
      easy: (10 + 4 * 2 + 10) * MINUTE,
      steady: 0,
      hard: 5 * 4 * MINUTE,
    })
    expect(after?.planned.easy).toBe((10 + 4 * 2 + 10 + 52) * MINUTE)
  })
})

describe('the easy share on the card and the index', () => {
  it('adds up the last four weeks and reads against the plan', () => {
    const plan = planOf([
      workout('2026-12-15', [0, 1, 2, 3], {
        minutes: 60,
        intervals: { repeats: 5, minutes: 4 },
      }),
      workout('2026-12-14', [4]),
    ])
    const weeks = easyWeeks(
      [
        // Five weeks back, outside the card's four.
        activity(new Date(2026, 10, 10), 0, 0, 5 * HOUR),
        activity(new Date(2026, 10, 24), 2 * HOUR, 0, 1 * HOUR),
        activity(new Date(2026, 11, 15), 5 * HOUR, 1 * HOUR, 1 * HOUR),
      ],
      plan,
      6,
      TODAY
    )

    const share = cardShare(weeks)

    expect(share).toEqual({ done: 70, planned: 80 })
    expect(share === undefined ? undefined : easyAndHardLine(share)).toBe(
      '70% easy, plan 80%'
    )
  })

  it('is none without time in zones in the last four weeks', () => {
    const weeks = easyWeeks(
      [
        activity(new Date(2026, 10, 10), 5 * HOUR),
        { startedAt: new Date(2026, 11, 15), timeInZones: [] },
      ],
      undefined,
      6,
      TODAY
    )

    expect(cardShare(weeks)).toBeUndefined()
  })
})

describe('a week whose easy share is well under the plan', () => {
  // The plan's week is 80% easy.
  const plan = planOf([
    workout('2026-12-15', [0, 1, 2, 3], {
      minutes: 60,
      intervals: { repeats: 5, minutes: 4 },
    }),
    workout('2026-12-14', [4]),
  ])
  const weekOf = (easy: number, hard: number, at = new Date(2026, 11, 15)) =>
    easyWeeks([activity(at, easy, 0, hard)], plan, 6, TODAY).at(-1)

  it('gets the note from 8 points under, never from rounding', () => {
    const under = weekOf(1.8 * HOUR, 0.7 * HOUR)
    // 72.4% easy, 7.6 points under, though it reads as 72%.
    const close = weekOf(1.81 * HOUR, 0.69 * HOUR)

    expect(under && easyTooHard(under)).toBe(true)
    expect(close && easyTooHard(close)).toBe(false)
  })

  it('never gets it under two hours in zones, or without a plan that week', () => {
    const short = weekOf(1 * HOUR, 0.9 * HOUR)
    const unplanned = easyWeeks(
      [activity(new Date(2026, 11, 8), 2 * HOUR, 0, 2 * HOUR)],
      plan,
      6,
      TODAY
    ).at(-2)

    expect(short && easyTooHard(short)).toBe(false)
    expect(unplanned && easyTooHard(unplanned)).toBe(false)
  })
})

describe("a week's bar", () => {
  it('splits into shares that add up to 100', () => {
    expect(sharesOf({ easy: 1, steady: 1, hard: 1 })).toEqual({
      easy: 34,
      steady: 33,
      hard: 33,
    })
  })
})
