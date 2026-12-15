import { describe, expect, it } from 'vitest'

import { goalEvent, input as planInput, THRESHOLDS } from './examples'
import { type Forecast, forecastGoalEvent } from './forecast'
import type { ForecastActivity, ForecastInput, GoalEvent } from './inputs'
import { planSeason } from './plan-season'

const TODAY = '2027-03-01'

const daysBefore = (days: number): string =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10)

// A run with no heart rate, which counts whole as an effort.
const run = (
  daysAgo: number,
  seconds = 2700,
  meters = 10_000
): ForecastActivity => ({
  on: daysBefore(daysAgo),
  sport: 'running',
  durationSeconds: seconds,
  distanceMeters: meters,
  trainingLoad: 60,
  best20MinutePower: null,
  paceByHeartRate: null,
})

// Every other day for 200 days, the last one yesterday, so Fitness has its history.
const runs = (seconds = 2700, meters = 10_000): ForecastActivity[] =>
  Array.from({ length: 100 }, (_, i) => run(1 + i * 2, seconds, meters))

const tenK = (overrides = {}) =>
  goalEvent({ distanceMeters: 10_000, date: '2027-03-21', ...overrides })

const input = (overrides: Partial<ForecastInput> = {}): ForecastInput => ({
  today: TODAY,
  goalEvent: tenK(),
  thresholds: THRESHOLDS.map((each) => ({ ...each, setOn: daysBefore(20) })),
  activities: runs(),
  plan: null,
  planFollowed: { due: 12, done: 12 },
  ...overrides,
})

const ranged = (forecast: Forecast) => {
  if (forecast.kind !== 'range') throw new Error('No range.')
  return forecast
}

const width = (forecast: Forecast): number =>
  ranged(forecast).onTheDay.slowestSeconds -
  ranged(forecast).onTheDay.fastestSeconds

const codes = (forecast: Forecast): string[] =>
  forecast.gaps.map(({ code }) => code)

const rides = (watts: number | null): ForecastActivity[] =>
  runs().map((each) => ({
    ...each,
    sport: 'cycling',
    best20MinutePower: watts,
  }))

describe('forecasting a Goal Event', () => {
  it('scales a 10 km with Riegel’s formula: 40:00 makes a half marathon of about 1:28:15', () => {
    const forecast = forecastGoalEvent(
      input({
        goalEvent: tenK({ distanceMeters: 21_097 }),
        activities: runs(2400),
        thresholds: [],
      })
    )

    expect(ranged(forecast).today.likelySeconds).toBe(5295)
  })

  it('always puts the likely result inside its range, the fastest end first', () => {
    const forecasts = [
      input(),
      input({ activities: [], planFollowed: null }),
      input({ goalEvent: tenK({ date: '2027-09-01' }) }),
      input({
        goalEvent: tenK({ sport: 'cycling', distanceMeters: 100_000 }),
        activities: rides(260),
      }),
    ].map((each) => ranged(forecastGoalEvent(each)))

    for (const { today, onTheDay } of forecasts)
      for (const range of [today, onTheDay]) {
        expect(range.fastestSeconds).toBeLessThan(range.likelySeconds)
        expect(range.likelySeconds).toBeLessThan(range.slowestSeconds)
      }
  })

  it('gives an Athlete with no recent efforts in its Sport low confidence and a gap that says so', () => {
    const fromThreshold = forecastGoalEvent(input({ activities: [] }))
    const fromNothing = forecastGoalEvent(
      input({ activities: [], thresholds: [] })
    )

    expect(fromThreshold.confidence).toBe('low')
    expect(codes(fromThreshold)).toContain('no-recent-efforts')
    expect(fromNothing.kind).toBe('none')
    expect(codes(fromNothing)).toEqual(['no-recent-efforts', 'no-threshold'])
  })

  it('is wider and less sure for a Goal Event far off than for one close by, and never high without a plan', () => {
    const close = forecastGoalEvent(input())
    const far = forecastGoalEvent(
      input({ goalEvent: tenK({ date: '2027-08-01' }) })
    )

    expect(close.confidence).toBe('high')
    expect(far.confidence).toBe('medium')
    expect(width(far)).toBeGreaterThan(width(close))
    expect(forecastGoalEvent(input({ planFollowed: null })).confidence).toBe(
      'medium'
    )
  })

  it('is slower on the day, and says why, when another Goal Event close before it takes its taper', () => {
    // An A half marathon a week before a B 10 km: the 10 km is raced in the half's recovery.
    const plan = planSeason(
      planInput({
        goalEvents: [
          goalEvent({ id: 'half', date: '2027-03-14' }),
          tenK({ id: 'ten', priority: 'B' }),
        ],
      })
    )
    const forecast = (tradeOffs = plan.tradeOffs) =>
      ranged(
        forecastGoalEvent(
          input({
            goalEvent: tenK({ id: 'ten', priority: 'B' }),
            plan: { ...plan, tradeOffs },
          })
        )
      )

    expect(forecast().gaps).toContainEqual({
      code: 'gives-way',
      params: { goalEvent: 'half', taperWeeks: 0, wanted: 1, slowerBy: 0.02 },
    })
    expect(forecast().onTheDay.likelySeconds).toBe(
      Math.round(forecast([]).onTheDay.likelySeconds * 1.02)
    )
  })

  it('is wider on the day when the plan was followed loosely', () => {
    const loosely = forecastGoalEvent(
      input({ planFollowed: { due: 12, done: 5 } })
    )

    expect(width(loosely)).toBeGreaterThan(width(forecastGoalEvent(input())))
    expect(codes(loosely)).toContain('plan-followed-loosely')
  })

  it('gets faster as recent efforts do, but never from one or two exceptional days', () => {
    const likely = (activities: ForecastActivity[]) =>
      ranged(forecastGoalEvent(input({ activities, thresholds: [] }))).today
        .likelySeconds

    expect(likely(runs(2500))).toBeLessThan(likely(runs(2700)))
    expect(likely([...runs(2700), run(3, 2300), run(5, 2300)])).toBe(
      likely(runs(2700))
    )
  })

  it('goes by recent efforts rather than a Threshold left long ago', () => {
    const stale = THRESHOLDS.map((each) => ({
      ...each,
      setOn: daysBefore(400),
    }))

    const forecast = forecastGoalEvent(
      input({ thresholds: stale, activities: runs(3300) })
    )

    expect(ranged(forecast).today.likelySeconds).toBe(3300)
    expect(codes(forecast)).toContain('threshold-old')
  })

  it('sets each Target against the range on the day, and never more than possible while the long session falls short', () => {
    const targets = (activities: ForecastActivity[]) =>
      ranged(
        forecastGoalEvent(
          input({
            activities,
            goalEvent: tenK({
              minimumTarget: { kind: 'time', seconds: 3000 },
              stretchTarget: { kind: 'time', seconds: 1800 },
            }),
          })
        )
      ).targets.map(({ outlook }) => outlook)

    expect(targets(runs())).toEqual(['likely', 'unlikely'])
    expect(targets(runs(720, 3000))).toEqual(['possible', 'unlikely'])
  })

  it('is never high on a marathon from short runs', () => {
    const forecast = forecastGoalEvent(
      input({
        goalEvent: tenK({ distanceMeters: 42_195 }),
        activities: runs(1200, 3500),
      })
    )

    expect(forecast.confidence).toBe('medium')
    expect(codes(forecast)).toContain('long-session-short')
  })

  it('forecasts a marathon entered as 42.2 km', () => {
    const forecast = forecastGoalEvent(
      input({
        goalEvent: tenK({ distanceMeters: 42_200 }),
        activities: runs(1200, 3500),
      })
    )

    expect(forecast.kind).not.toBe('none')
  })

  it('stays low beyond what Riegel’s formula covers, and gives no range past the marathon or a 6-hour ride', () => {
    const track = forecastGoalEvent(
      input({ goalEvent: tenK({ distanceMeters: 400 }) })
    )
    const slowMarathon = forecastGoalEvent(
      input({
        goalEvent: tenK({ distanceMeters: 42_195 }),
        activities: runs(4200),
        thresholds: [],
      })
    )
    const ultra = forecastGoalEvent(
      input({ goalEvent: tenK({ distanceMeters: 100_000 }) })
    )
    const brevet = forecastGoalEvent(
      input({
        goalEvent: tenK({ sport: 'cycling', distanceMeters: 300_000 }),
        activities: rides(260),
      })
    )

    for (const forecast of [track, slowMarathon]) {
      expect(forecast.confidence).toBe('low')
      expect(codes(forecast)).toContain('beyond-model')
    }
    for (const forecast of [ultra, brevet]) {
      expect(forecast.kind).toBe('none')
      expect(codes(forecast)).toContain('beyond-model')
    }
  })

  it('keeps a ride low, slower only at its slow end for the unknown course, and says when it has no power', () => {
    const forecast = ranged(
      forecastGoalEvent(
        input({
          goalEvent: tenK({ sport: 'cycling', distanceMeters: 100_000 }),
          activities: rides(260),
        })
      )
    )
    const { fastestSeconds, likelySeconds, slowestSeconds } = forecast.today

    expect(forecast.confidence).toBe('low')
    expect(codes(forecast)).toContain('course-unknown')
    expect(slowestSeconds - likelySeconds).toBeGreaterThan(
      (likelySeconds - fastestSeconds) * 4
    )
    expect(
      codes(
        forecastGoalEvent(
          input({
            goalEvent: tenK({ sport: 'cycling', distanceMeters: 100_000 }),
            activities: rides(null),
          })
        )
      )
    ).toContain('no-power')
  })

  it('gives a ride with its course a range above low, slower for its climbs and for a heavier rider', () => {
    const ride = (
      climbingMeters: number | null,
      weightKilograms: number | null = 70
    ) =>
      forecastGoalEvent(
        input({
          goalEvent: tenK({
            sport: 'cycling',
            distanceMeters: 100_000,
            climbingMeters,
          }),
          activities: rides(260),
          weightKilograms,
        })
      )
    const likely = (forecast: Forecast) => ranged(forecast).today.likelySeconds

    expect(ride(null).confidence).toBe('low')
    expect(ride(1500).confidence).toBe('medium')
    expect(codes(ride(1500))).not.toContain('course-unknown')
    expect(likely(ride(1500))).toBeGreaterThan(likely(ride(0)))
    expect(likely(ride(1500, 90))).toBeGreaterThan(likely(ride(1500)))
    expect(codes(ride(1500, null))).toContain('weight-unknown')
  })

  it('takes a course type as its whole band: wider and less sure than its exact climbing, which outweighs it', () => {
    const course = (sport: 'cycling' | 'running', given: Partial<GoalEvent>) =>
      ranged(
        forecastGoalEvent(
          input({
            goalEvent: tenK({
              sport,
              distanceMeters: sport === 'cycling' ? 100_000 : 10_000,
              ...given,
            }),
            ...(sport === 'cycling' ? { activities: rides(260) } : {}),
            weightKilograms: 70,
          })
        )
      )
    const spread = ({ today }: ReturnType<typeof ranged>) =>
      today.slowestSeconds - today.fastestSeconds

    const hilly = course('cycling', { courseType: 'hilly' })
    const exact = course('cycling', {
      courseType: 'hilly',
      climbingMeters: 1450,
    })
    expect(spread(hilly)).toBeGreaterThan(spread(exact))
    expect(codes(hilly)).toContain('course-type-only')
    expect(codes(exact)).not.toContain('course-type-only')
    // A run climbs too, and one with no course stays flat.
    const runTime = (given: Partial<GoalEvent>) =>
      course('running', given).today.likelySeconds
    expect(runTime({ courseType: 'hilly' })).toBeGreaterThan(runTime({}))
    expect(runTime({ climbingMeters: 0 })).toBe(runTime({}))
  })

  it('goes faster for an Athlete who races faster than they train, by at most 5%', () => {
    const raced = (seconds: number) =>
      ranged(
        forecastGoalEvent(
          input({
            activities: [...runs(), { ...run(10, seconds), race: true }],
            thresholds: [],
          })
        )
      )

    expect(raced(2580).today.likelySeconds).toBe(2580)
    expect(raced(2000).today.likelySeconds).toBe(2565)
    expect(raced(2580).factors.map(({ code }) => code)).toContain('races')
  })

  it('moves nothing by the day, and says so, on less history than Fitness needs', () => {
    const forecast = forecastGoalEvent(
      input({ activities: runs().slice(0, 30) })
    )

    expect(codes(forecast)).toContain('short-history')
    expect(forecast.confidence).toBe('medium')
  })
})
