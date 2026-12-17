import { describe, expect, it } from 'vitest'

import { headlineOf, workoutsThisMonth } from './headline'

const today = '2026-12-17'

const range = (likely: number) => ({
  fastestSeconds: likely - 300,
  likelySeconds: likely,
  slowestSeconds: likely + 300,
})

const week = (weekOf: string, likely: number) => ({
  weekOf,
  day: weekOf,
  confidence: 'medium',
  today: null,
  onTheDay: range(likely),
})

// Late November's Forecast, before this month began.
const history = [week('2026-11-16', 13_200), week('2026-11-23', 13_000)]

const noWorkouts = { planned: 0, done: 0 }

describe('the headline on top of Progress', () => {
  it('names the month and a Forecast that came down', () => {
    expect(
      headlineOf({
        today,
        forecast: { onTheDay: range(12_660), history },
        workouts: { planned: 15, done: 14 },
      })
    ).toEqual({
      when: 'December so far',
      facts: ['Forecast down to about 3 h 31', '14 of 15 Workouts done'],
    })
  })

  it('names a Forecast that held steady when nothing improved', () => {
    expect(
      headlineOf({
        today,
        forecast: { onTheDay: range(12_900), history },
        workouts: noWorkouts,
      })?.facts
    ).toEqual(['Forecast held at about 3 h 35'])
  })

  it('names a better Threshold instead of a Forecast that only held', () => {
    expect(
      headlineOf({
        today,
        forecast: { onTheDay: range(12_900), history },
        threshold: 'Threshold pace to 4:32 /km',
        workouts: noWorkouts,
      })?.facts
    ).toEqual(['Threshold pace to 4:32 /km'])
  })

  it('never names a Forecast that got slower', () => {
    expect(
      headlineOf({
        today,
        forecast: { onTheDay: range(13_800), history },
        workouts: { planned: 4, done: 3 },
      })?.facts
    ).toEqual(['3 of 4 Workouts done'])
  })

  it('compares with the last Forecast worked out before the month, not a week that straddles it', () => {
    // January 2027 starts on a Friday, so the week of 28 December holds Sunday 3 January's slower Forecast.
    const straddling = [
      week('2026-12-21', 13_000),
      { ...week('2026-12-28', 13_800), day: '2027-01-03' },
    ]

    expect(
      headlineOf({
        today: '2027-01-17',
        forecast: { onTheDay: range(13_000), history: straddling },
        workouts: noWorkouts,
      })?.facts
    ).toEqual(['Forecast held at about 3 h 37'])
  })

  it('shows no card with no good news to tell', () => {
    expect(
      headlineOf({
        today,
        forecast: { onTheDay: range(12_660), history: [] },
        workouts: noWorkouts,
      })
    ).toBeUndefined()
  })
})

const workout = (id: string, date: string, kind = 'endurance') => ({
  id,
  date,
  kind,
})

describe("this month's Workouts", () => {
  it('count the days so far, and today only once done', () => {
    const plan = [
      workout('november', '2026-11-30'),
      workout('missed', '2026-12-01'),
      workout('done', '2026-12-10'),
      workout('race', '2026-12-12', 'goal-event'),
      workout('today', today),
      workout('tomorrow', '2026-12-18'),
    ]

    expect(workoutsThisMonth(plan, new Set(['done', 'race']), today)).toEqual({
      planned: 2,
      done: 1,
    })
    expect(workoutsThisMonth(plan, new Set(['done', 'today']), today)).toEqual({
      planned: 3,
      done: 2,
    })
  })
})
