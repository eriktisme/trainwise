import { describe, expect, it } from 'vitest'

import { checkPlan } from './check'
import { dayNumber, dayOf } from './days'
import {
  codesOf,
  goalEvent,
  history,
  input,
  interruption,
  trainingOf,
  weeksOf,
} from './examples'
import { SCENARIOS } from './golden/scenarios'
import type { PlanInput } from './inputs'
import { planSeason } from './plan-season'
import { beforeTimeOffOf, timeOffBefore } from './time-off-return'

const athlete = (overrides: Partial<PlanInput> = {}): PlanInput =>
  input({
    recentActivities: history(400),
    availability: { ...input().availability, hoursPerWeek: 12 },
    goalEvents: [goalEvent({ date: '2027-08-01' })],
    ...overrides,
  })

// Sixteen days, to a Tuesday.
const surgery = interruption({
  type: 'surgery',
  startsOn: '2027-02-08',
  endsOn: '2027-02-23',
})

const loads = (plan: ReturnType<typeof planSeason>, from: string) =>
  weeksOf(plan)
    .filter(({ startsOn }) => startsOn >= from)
    .map(({ trainingLoad }) => trainingLoad)

describe('the return from time off', () => {
  it('comes back in two easy steps after surgery, each as long as the time off, then to the training before it', () => {
    const made = athlete({ interruptions: [surgery] })
    const plan = planSeason(made)
    const before = Math.max(...loads(plan, '2027-01-04').slice(0, 5))
    const [first, second, , , , sixth] = loads(plan, '2027-03-01')

    expect(first).toBeGreaterThan(0.4 * before)
    expect(first).toBeLessThanOrEqual(0.5 * before)
    expect(second).toBeLessThanOrEqual(0.75 * before)
    expect(sixth).toBeGreaterThan(0.9 * before)
    expect(
      trainingOf(plan).filter(
        ({ kind, date }) =>
          kind === 'hard' && date > '2027-02-23' && date <= '2027-03-27'
      )
    ).toEqual([])
    expect(codesOf(checkPlan(made, plan))).toEqual([])
  })

  it('plans the same return when drafted during it as before it, so the time off counts once', () => {
    const ahead = planSeason(athlete({ interruptions: [surgery] }))
    const startsOn = '2027-03-08'
    const done = trainingOf(ahead)
      .filter(({ date }) => date < startsOn)
      .map((w) => ({
        on: w.date,
        sport:
          w.sport === 'cycling' ? ('cycling' as const) : ('running' as const),
        trainingLoad: w.trainingLoad,
      }))
    const during = athlete({ startsOn, interruptions: [surgery] })
    const from = timeOffBefore(during)
    if (from === null) throw new Error('No time off before the plan.')
    expect(from).toBe('2027-02-08')
    const drafted = planSeason({
      ...during,
      recentActivities: done.filter(
        ({ on }) => dayNumber(on) >= dayNumber(startsOn) - 35
      ),
      beforeTimeOff: beforeTimeOffOf(from, done, [], []),
    })
    const [now, then] = [drafted, ahead].map((plan) =>
      loads(plan, startsOn)
        .slice(0, 4)
        .reduce((sum, load) => sum + load, 0)
    ) as [number, number]
    expect(now / then).toBeGreaterThan(0.8)
    expect(now / then).toBeLessThan(1.1)
  })

  it('gives the long ride back step by step, rather than starting it over', () => {
    const rides = Array.from({ length: 4 }, (_, week) => ({
      on: dayOf(dayNumber('2027-01-02') - 7 * week),
      minutes: 200,
    }))
    const longest = (recentRides: PlanInput['recentRides']) =>
      Math.max(
        0,
        ...trainingOf(
          planSeason(
            athlete({
              sports: ['cycling'],
              recentActivities: history(500, ['cycling']),
              goalEvents: [],
              recentRides,
              interruptions: [
                interruption({ startsOn: '2027-01-11', endsOn: '2027-01-20' }),
              ],
            })
          )
        )
          .filter(({ date }) => date > '2027-01-20' && date < '2027-02-15')
          .map(({ minutes }) => minutes)
      )
    expect(longest(rides)).toBeGreaterThanOrEqual(190)
    expect(longest([])).toBeLessThan(170)
  })
})

describe('the training level', () => {
  it('is back where it was six weeks after two days away', () => {
    const later = (interruptions: PlanInput['interruptions']) =>
      loads(
        planSeason({
          ...(SCENARIOS['time-crunched'] as PlanInput),
          interruptions,
        }),
        '2027-03-01'
      )
        .slice(0, 4)
        .reduce((sum, load) => sum + load, 0)
    const away = interruption({ startsOn: '2027-01-17', endsOn: '2027-01-18' })
    expect(later([away])).toBeGreaterThan(0.95 * later([]))
  })

  it('never falls because a Week could not hold what it aimed at', () => {
    const plan = planSeason(
      input({
        recentActivities: history(700),
        recentRuns: [{ on: '2027-01-02', minutes: 70 }],
        availability: { ...input().availability, hoursPerWeek: 14 },
        goalEvents: [goalEvent({ distanceMeters: 42_195 })],
        interruptions: [
          interruption({
            type: 'illness',
            startsOn: '2027-01-18',
            endsOn: '2027-01-24',
          }),
        ],
      })
    )
    const loading = weeksOf(plan).filter(
      ({ kind, startsOn }) => kind === 'loading' && startsOn > '2027-02-08'
    )
    expect(loading.every((w) => w.trainingLoad < w.target)).toBe(true)
    expect(loading.at(-1)?.target).toBeGreaterThanOrEqual(
      loading[0]?.target ?? 0
    )
  })
})
