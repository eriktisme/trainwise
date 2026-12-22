import { describe, expect, it } from 'vitest'

import { checkChange, checkPlan } from './check'
import { dayNumber, dayOf } from './days'
import {
  codesOf,
  goalEvent,
  history,
  input,
  interruption,
  STARTS_ON,
  trainingOf,
} from './examples'
import type { PlanInput, RecentRun } from './inputs'
import { optionsFor, withChanges } from './options'
import type { SeasonPlan, Workout } from './plan'
import { planSeason } from './plan-season'

// A run of these minutes every other day of the four weeks before the plan.
const runsOf = (minutes: number): RecentRun[] =>
  Array.from({ length: 14 }, (_, i) => ({
    on: dayOf(dayNumber(STARTS_ON) - 1 - 2 * i),
    minutes,
  }))

const runner = (overrides: Partial<PlanInput> = {}): PlanInput =>
  input({
    sports: ['running'],
    recentActivities: history(250, ['running']),
    ...overrides,
  })

const runs = (plan: SeasonPlan) =>
  trainingOf(plan).filter((w) => w.sport === 'running')
const longs = (plan: SeasonPlan) =>
  runs(plan).filter(({ kind }) => kind === 'long')
const minutesOf = (workouts: readonly { readonly minutes: number }[]) =>
  workouts.map(({ minutes }) => minutes)
const cappedOf = (w: Workout | undefined) =>
  w?.reasons.find(({ code }) => code === 'run-capped')?.params

describe('the limit on one run', () => {
  it('starts the long run from the longest run, not from the load, and says so', () => {
    const [first] = longs(planSeason(runner({ recentRuns: runsOf(58) })))
    // The Week's hard run of 60 minutes is the longest by then, up from 58.
    expect(first?.minutes).toBe(65)
    expect(cappedOf(first)).toEqual({ most: 65, longest: 60 })
  })

  it('starts someone who has not run for 30 days at 30 minutes, and still brings them to a long run', () => {
    const plan = planSeason(runner({ recentRuns: [], recentActivities: [] }))
    const [first] = runs(plan)
    expect(first?.minutes).toBe(30)
    expect(cappedOf(first)).toEqual({ most: 30, longest: 0 })
    expect(Math.max(...minutesOf(longs(plan)))).toBeGreaterThanOrEqual(60)
  })

  it('grows again from the runs since time off, not from the long run before it', () => {
    const ill = runner({
      goalEvents: [goalEvent({ distanceMeters: 42_195 })],
      interruptions: [
        interruption({
          type: 'illness',
          startsOn: '2027-02-15',
          endsOn: '2027-02-28',
        }),
      ],
    })
    const firstBack = (made: PlanInput) =>
      longs(planSeason(made)).find(({ date }) => date > '2027-02-28')?.minutes
    // The long runs before it, still within 30 days, would let it grow at once.
    expect(firstBack({ ...ill, recentRuns: runsOf(100) })).toBe(firstBack(ill))
  })

  it('plans an input stored before runs were known as it did then', () => {
    const [first] = longs(planSeason(runner()))
    expect(first?.minutes).toBeGreaterThan(1.1 * 58)
    expect(codesOf(checkPlan(runner(), planSeason(runner())))).toEqual([])
  })

  it('shortens the later runs a shortened long run leaves too long, rather than refuse it', () => {
    const made = runner({ recentRuns: runsOf(50) })
    const plan = planSeason(made)
    const shorter = longs(plan).flatMap((long) =>
      optionsFor(made, plan, long, dayOf(dayNumber(long.date) - 1)).filter(
        ({ kind }) => kind === 'shorten'
      )
    )
    expect(shorter.flatMap(({ violations }) => violations)).toEqual([])
    expect(
      shorter.flatMap(({ buildsBack }) =>
        buildsBack.map(({ to }) => cappedOf(to))
      )
    ).toContainEqual({
      most: expect.any(Number),
      longest: expect.any(Number),
    })
  })

  it('refuses a run made longer than the limit, and lets a plan already past it change', () => {
    const made = runner({ recentRuns: runsOf(40) })
    // Drafted before the limit, so its first long run is past it.
    const old = planSeason(runner())
    const [first] = longs(old)
    if (first === undefined || first.kind !== 'long')
      throw new Error('No long run.')
    expect(codesOf(checkPlan(made, old))).toContain('run-length')
    const moved = withChanges(old, [
      { from: first, to: { ...first, date: dayOf(dayNumber(first.date) - 1) } },
    ])
    expect(codesOf(checkChange(made, old, moved))).not.toContain('run-length')
    const plan = planSeason(made)
    const [easy] = runs(plan).filter(({ kind }) => kind === 'easy')
    if (easy === undefined) throw new Error('No easy run.')
    expect(
      checkChange(
        made,
        plan,
        withChanges(plan, [{ from: easy, to: { ...easy, minutes: 90 } }])
      )
    ).toContainEqual({ code: 'run-length', date: easy.date })
  })
})
