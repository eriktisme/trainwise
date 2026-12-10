import { describe, expect, it } from 'vitest'

import { forecastGoalEvent, type ForecastActivity } from '@/domain/engine'
import { THRESHOLDS } from '@/domain/engine/examples'

import type { ForecastSources, StoredForecast } from '../domain/forecast'
import type { GoalEvent } from '../domain/goal-event'
import { type ForecastPorts, updateForecasts } from './forecasts'

const TODAY = '2027-03-10'

const tenK = (overrides: Partial<GoalEvent> = {}): GoalEvent => ({
  id: 'ten-k',
  name: 'Spring 10 km',
  date: '2027-04-25',
  sport: 'running',
  distanceMeters: 10_000,
  priority: 'A',
  minimumTarget: { kind: 'time', seconds: 2700 },
  stretchTarget: null,
  ...overrides,
})

// A hard 8 km every few days, so each forecast rests on recent efforts.
const run = (on: string): ForecastActivity => ({
  on,
  sport: 'running',
  durationSeconds: 2400,
  distanceMeters: 8000,
  trainingLoad: 70,
  best20MinutePower: null,
  paceByHeartRate: null,
})

const athlete = (
  goalEvents: readonly GoalEvent[],
  sources: Partial<ForecastSources> = {}
) => {
  const stored: StoredForecast[] = []
  const kept: string[][] = []
  const ports: ForecastPorts = {
    forecasts: {
      store: async (worked) => {
        stored.push(...worked)
      },
      keepOnly: async (ids) => {
        kept.push([...ids])
      },
    },
    goalEvents: async () => goalEvents,
    today: async () => TODAY,
    sourcesFor: async () => ({
      thresholds: THRESHOLDS.map((each) => ({ ...each, setOn: '2027-03-01' })),
      activities: ['2027-02-20', '2027-02-27', '2027-03-06'].map(run),
      plan: null,
      planned: [],
      done: new Set(),
      ...sources,
    }),
  }
  return { ports, stored, kept }
}

describe('updating Forecasts', () => {
  it('keeps one for each Goal Event ahead and none for one already past', async () => {
    const { ports, stored, kept } = athlete([
      tenK({ id: 'last-autumn', date: '2026-10-10' }),
      tenK(),
      tenK({ id: 'on-the-day', date: TODAY }),
    ])

    await updateForecasts(ports)

    expect(stored.map(({ goalEventId, day }) => [goalEventId, day])).toEqual([
      ['ten-k', TODAY],
      ['on-the-day', TODAY],
    ])
    expect(kept).toEqual([['ten-k', 'on-the-day']])
  })

  it('keeps an input that, with its Season Plan, gives the same Forecast again', async () => {
    const { ports, stored } = athlete([tenK()])

    await updateForecasts(ports)

    const [kept] = stored
    if (kept === undefined) throw new Error('No Forecast was kept.')
    expect(kept.forecast.kind).toBe('range')
    expect(forecastGoalEvent({ ...kept.input, plan: null })).toEqual(
      kept.forecast
    )
  })

  it('counts the plan’s Workouts due in the four weeks before today, and those done, leaving today out', async () => {
    const { ports, stored } = athlete([tenK()], {
      planned: [
        { date: '2027-02-09', workoutIds: ['too-early'] },
        { date: '2027-02-10', workoutIds: ['first', 'second'] },
        { date: '2027-03-09', workoutIds: ['last'] },
        { date: TODAY, workoutIds: ['today'] },
      ],
      done: new Set(['first', 'last', 'today', 'too-early']),
    })

    await updateForecasts(ports)

    expect(stored[0]?.input.planFollowed).toEqual({ due: 3, done: 2 })
  })

  it('works a history out week by week, each from only what had happened by its day', async () => {
    const { ports, stored } = athlete([tenK()])

    await updateForecasts(ports, { weeksBefore: 2 })

    expect(
      stored.map(({ day, input }) => [
        day,
        input.activities.map(({ on }) => on),
      ])
    ).toEqual([
      ['2027-02-24', ['2027-02-20']],
      ['2027-03-03', ['2027-02-20', '2027-02-27']],
      [TODAY, ['2027-02-20', '2027-02-27', '2027-03-06']],
    ])
  })
})
