import { describe, expect, it } from 'vitest'

import {
  codesOf,
  goalEvent,
  history,
  input,
  interruption,
  trainingOf,
  weeksOf,
} from './examples'
import { WEEKDAYS } from './days'
import { historyLoads, planSeason } from './plan-season'
import { FLOOR_LOAD } from './rules'

describe('the load limit', () => {
  it('never lets a Week rise more than 10% over the busiest of the four before it, after a marathon too', () => {
    const plan = planSeason(
      input({
        availability: {
          hoursPerWeek: 16,
          preferredDays: WEEKDAYS.map((day) => ({ day, times: ['morning'] })),
          doubleDays: ['tuesday', 'thursday'],
          gymAccess: false,
        },
        goalEvents: [
          goalEvent({
            id: 'marathon',
            date: '2027-04-25',
            distanceMeters: 42_195,
          }),
          goalEvent({
            id: 'ten',
            date: '2027-08-29',
            distanceMeters: 10_000,
            priority: 'B',
          }),
        ],
      })
    )
    const loads = [
      ...historyLoads(input()),
      ...weeksOf(plan).map((week) => week.trainingLoad),
    ]

    loads.slice(4).forEach((load, i) => {
      const busiest = Math.max(...loads.slice(i, i + 4))
      expect(load).toBeLessThanOrEqual(Math.max(1.1 * busiest, FLOOR_LOAD))
    })
    expect(
      weeksOf(plan).some((week) =>
        codesOf(week.reasons).includes('ramp-capped')
      )
    ).toBe(true)
  })

  it('always leaves room for two easy hours, so training restarts after long time off', () => {
    const plan = planSeason(
      input({
        interruptions: [
          interruption({
            type: 'illness',
            startsOn: '2027-01-04',
            endsOn: '2027-02-21',
          }),
        ],
      })
    )
    const back = weeksOf(plan).find((week) => week.startsOn === '2027-02-22')

    expect(back?.trainingLoad).toBeGreaterThan(0)
    expect(back?.trainingLoad).toBeLessThanOrEqual(FLOOR_LOAD)
  })

  it('makes nothing up after time off: the first Week back is capped below the busiest Week before it', () => {
    const plan = planSeason(input())
    const off = planSeason(input({ interruptions: [interruption()] }))
    const before = weeksOf(off).filter((week) => week.startsOn < '2027-02-08')
    const busiest = Math.max(
      ...before.slice(-4).map((week) => week.trainingLoad)
    )
    const back = weeksOf(off).find((week) => week.startsOn === '2027-02-15')

    expect(back?.ceiling).toBe(Math.floor(busiest * 0.8))
    expect(back?.trainingLoad).toBeLessThan(busiest)
    expect(codesOf(back?.reasons ?? [])).toContain('restart-capped')
    const sameWeekWithout = weeksOf(plan).find(
      (week) => week.startsOn === '2027-02-15'
    )
    expect(back?.trainingLoad).toBeLessThan(sameWeekWithout?.trainingLoad ?? 0)
  })

  it('counts time off as the rest a recovery Week would have given', () => {
    const plan = planSeason(
      input({
        interruptions: [
          interruption({ startsOn: '2027-01-18', endsOn: '2027-01-24' }),
        ],
      })
    )
    const after = weeksOf(plan).find((week) => week.startsOn === '2027-01-25')

    expect(after?.kind).toBe('loading')
    expect(codesOf(after?.reasons ?? [])).toContain('rest-already-taken')
  })

  it('starts from the Training Load of the last four weeks', () => {
    const light = weeksOf(
      planSeason(input({ recentActivities: history(200) }))
    )[0]
    const heavy = weeksOf(
      planSeason(input({ recentActivities: history(400) }))
    )[0]

    expect(light?.target).toBe(Math.floor(200 * 1.07))
    expect(heavy?.target).toBeGreaterThan(light?.target ?? 0)
  })

  it('keeps hard sessions to at most 40% of a Week’s target, so most of it stays easy', () => {
    const plan = planSeason(
      input({
        availability: { ...input().availability, hoursPerWeek: 2 },
        recentActivities: history(100),
      })
    )

    for (const week of weeksOf(plan)) {
      const hard = week.workouts
        .filter((w) => w.kind === 'hard')
        .reduce((sum, w) => sum + ('trainingLoad' in w ? w.trainingLoad : 0), 0)
      expect(hard).toBeLessThanOrEqual(0.4 * week.target)
    }
    expect(trainingOf(plan).some((w) => w.kind === 'hard')).toBe(true)
  })
})
