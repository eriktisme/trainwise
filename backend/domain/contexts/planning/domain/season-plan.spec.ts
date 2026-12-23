import { describe, expect, it } from 'vitest'

import type { PlanInput, SeasonPlan, Workout } from '@/domain/engine'

import {
  daysBefore,
  inputsMoved,
  recentSessionsOf,
  type SeasonPlanVersion,
  todayAsDrafted,
  withPastDays,
} from './season-plan'
import { keyedWorkoutsOf } from './workouts'

const run = (date: string, minutes: number): Workout => ({
  kind: 'easy',
  date,
  sport: 'running',
  template: 'easy-run',
  minutes,
  trainingLoad: minutes,
  warmUp: null,
  main: {
    kind: 'steady',
    minutes,
    intensity: 'endurance',
    targets: { power: null, pace: null, heartRate: null, zone: null },
  },
  coolDown: null,
  reasons: [],
})

// A Base Phase from its first day, a run of `minutes` on each Tuesday and Saturday from that day on.
const basePlan = (startsOn: string, mondays: string[], minutes: number) => {
  const weeks = mondays.map((monday) => {
    const workouts = [daysBefore(monday, -1), daysBefore(monday, -5)]
      .filter((day) => day >= startsOn)
      .map((day) => run(day, minutes))
    const total = workouts.length * minutes
    return {
      startsOn: monday,
      kind: 'loading' as const,
      ceiling: 400,
      target: total,
      trainingLoad: total,
      minutes: total,
      workouts,
      reasons: [],
    }
  })
  return {
    engineVersion: 'test',
    startsOn,
    tradeOffs: [],
    phases: [
      {
        kind: 'base' as const,
        startsOn: mondays[0] as string,
        endsOn: daysBefore(mondays.at(-1) as string, -6),
        reasons: [],
        weeks,
      },
    ],
  } satisfies SeasonPlan
}

// Approved on Monday 30 November, then a Draft approved on Friday 18 December.
const before = basePlan(
  '2026-11-30',
  ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21'],
  40
)
const after = basePlan('2026-12-18', ['2026-12-14', '2026-12-21'], 60)

describe('the Season Plan with its past days', () => {
  it('leaves out a Version that ended before a gap, as an earlier season', () => {
    const plan = withPastDays(after, [
      { plan: before, from: '2026-11-30', until: '2026-12-10' },
    ])

    expect(plan).toEqual(after)
  })
})

describe('today as approving a Draft leaves it, while nothing on it is done', () => {
  const today = '2026-12-22'
  const planned = {
    date: today,
    workouts: keyedWorkoutsOf(before).filter(
      ({ workout }) => workout.date === today
    ),
  }
  const minutesOn = (plan: SeasonPlan) =>
    todayAsDrafted(planned, plan).workouts.map(({ workout }) =>
      workout.kind === 'goal-event' ? 0 : workout.minutes
    )

  it('takes a Draft that leaves today out or eases it, and never one that makes it harder', () => {
    expect(minutesOn(basePlan('2026-12-23', ['2026-12-21'], 40))).toEqual([])
    expect(minutesOn(basePlan(today, ['2026-12-21'], 30))).toEqual([30])
    expect(minutesOn(basePlan(today, ['2026-12-21'], 60))).toEqual([40])
  })
})

describe('the runs the plan grows from', () => {
  it('leaves out rides and races', () => {
    const activity = { on: '2026-12-01', durationSeconds: 3_570, raced: false }
    expect(
      recentSessionsOf('running', [
        { ...activity, sport: 'running' },
        { ...activity, sport: 'running', raced: true },
        { ...activity, sport: 'cycling' },
      ])
    ).toEqual([{ on: '2026-12-01', minutes: 60 }])
  })

  it('draft again only when they are asked for and changed, never for a Version stored without them', () => {
    const input = (recentRuns?: PlanInput['recentRuns']) =>
      ({
        startsOn: '2026-12-18',
        goalEvents: [],
        recentActivities: [],
        ...(recentRuns === undefined ? {} : { recentRuns }),
      }) as unknown as PlanInput
    const version = (stored: PlanInput) =>
      ({ input: stored }) as unknown as SeasonPlanVersion
    const [hour, longer] = [60, 90].map((minutes) =>
      input([{ on: '2026-12-01', minutes }])
    ) as [PlanInput, PlanInput]

    expect(inputsMoved(version(input()), hour, { history: true })).toBe(false)
    expect(inputsMoved(version(hour), longer)).toBe(false)
    expect(inputsMoved(version(hour), longer, { history: true })).toBe(true)
  })
})
