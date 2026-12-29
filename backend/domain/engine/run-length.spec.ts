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

  it('brings the long run back within 10% of the longest of the 30 days before it after three weeks of illness', () => {
    const made = runner({
      goalEvents: [goalEvent({ distanceMeters: 42_195 })],
      recentRuns: runsOf(80),
      interruptions: [
        interruption({
          type: 'illness',
          startsOn: '2027-02-01',
          endsOn: '2027-02-21',
        }),
      ],
    })
    const plan = planSeason(made)
    const back = longs(plan).find(({ date }) => date > '2027-02-21')
    if (back === undefined) throw new Error('No long run after the illness.')
    const before = runs(plan).filter(({ date }) => {
      const days = dayNumber(back.date) - dayNumber(date)
      return days >= 1 && days <= 30
    })
    expect(back.minutes).toBeLessThanOrEqual(
      1.1 * Math.max(...minutesOf(before))
    )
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
    const later = shorter.flatMap(({ buildsBack }) => buildsBack)
    expect(later.filter(({ to }) => cappedOf(to))).not.toEqual([])
  })

  it('refuses a swap that brings a long run before the runs it grows from', () => {
    const made = runner({ recentRuns: runsOf(40) })
    const plan = planSeason(made)
    const refused = longs(plan).flatMap((long) =>
      optionsFor(made, plan, long, dayOf(dayNumber(long.date) - 7)).filter(
        ({ kind, violations }) =>
          kind === 'swap' && codesOf(violations).join() === 'run-length'
      )
    )
    expect(refused).not.toEqual([])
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

describe('long sessions start from what the athlete does already', () => {
  const rider = (overrides: Partial<PlanInput> = {}): PlanInput =>
    input({
      sports: ['running', 'cycling'],
      goalEvents: [goalEvent({ distanceMeters: 42_195 })],
      availability: { ...input().availability, hoursPerWeek: 14 },
      recentActivities: history(700),
      recentRuns: runsOf(70),
      recentRides: runsOf(210),
      ...overrides,
    })
  const longRides = (plan: SeasonPlan) =>
    minutesOf(
      trainingOf(plan).filter(
        ({ kind, sport }) => kind === 'long' && sport === 'cycling'
      )
    )
  const ride = goalEvent({
    id: 'ride',
    date: '2027-05-16',
    sport: 'cycling',
    distanceMeters: 300_000,
    priority: 'B',
  })

  it('keeps the long ride of someone who rides long, and never makes it longer without a ride ahead', () => {
    const [first] = longRides(planSeason(rider({ recentRides: undefined })))
    expect(first).toBeLessThan(150)
    expect(longRides(planSeason(rider()))[0]).toBeGreaterThanOrEqual(180)
    expect(Math.max(...longRides(planSeason(rider())))).toBeLessThanOrEqual(210)
  })

  it('makes it longer towards a long ride of B priority behind a marathon', () => {
    const made = rider({
      goalEvents: [goalEvent({ distanceMeters: 42_195 }), ride],
    })
    expect(Math.max(...longRides(planSeason(made)))).toBeGreaterThan(210)
    expect(codesOf(checkPlan(made, planSeason(made)))).toEqual([])
  })

  it('grows again from the rides since time off, not from the long ride before it', () => {
    const away = interruption({
      type: 'travel',
      startsOn: '2026-12-28',
      endsOn: '2027-01-03',
    })
    const before = runsOf(210).filter(({ on }) => on < away.startsOn)
    const first = (interruptions: PlanInput['interruptions']) =>
      longRides(planSeason(rider({ recentRides: before, interruptions })))[0]
    expect(first([])).toBeGreaterThanOrEqual(180)
    expect(first([away])).toBeLessThan(150)
  })

  it('keeps the long run of someone who runs long with no race ahead', () => {
    const first = (minutes: number) =>
      longs(
        planSeason(
          runner({
            goalEvents: [],
            recentActivities: history(400, ['running']),
            availability: { ...input().availability, hoursPerWeek: 9 },
            recentRuns: runsOf(minutes),
          })
        )
      )[0]?.minutes
    expect(first(110)).toBeGreaterThan(first(70) ?? 0)
    expect(first(110)).toBeLessThanOrEqual(120)
  })
})
