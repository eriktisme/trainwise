import { forecastGoalEvent, RECAP_DAYS } from '@/domain/engine'

import {
  type ForecastSources,
  forecastInputOf,
  type StoredForecast,
  weekOf,
} from '../domain/forecast'
import type { GoalEvent } from '../domain/goal-event'
import { daysBefore } from '../domain/season-plan'

/** The Athlete's stored Forecasts. */
export interface AthletesForecasts {
  /** Keeps each as its Goal Event's Forecast for its week, in place of one already kept that week. */
  readonly store: (forecasts: readonly StoredForecast[]) => Promise<void>
  /** Deletes the Forecasts of every Goal Event but these. */
  readonly keepOnly: (goalEventIds: readonly string[]) => Promise<void>
}

export interface ForecastPorts {
  readonly forecasts: AthletesForecasts
  readonly goalEvents: () => Promise<readonly GoalEvent[]>
  /** The Athlete's today, in the time zone their phone last sent. */
  readonly today: () => Promise<string>
  /** What Forecasts from `from` to `until`, both included, are worked out from. */
  readonly sourcesFor: (from: string, until: string) => Promise<ForecastSources>
}

/**
 * Works out the Forecast of each Goal Event not yet past, today and, given
 * `weeksBefore`, on the same weekday of as many weeks before, and keeps each
 * as its week's, so the history holds the last of each week. A Goal Event
 * past keeps its last one while its race is recapped, and then none, as
 * does one deleted. Answers how many were kept.
 */
export const updateForecasts = async (
  ports: ForecastPorts,
  { weeksBefore = 0 }: { readonly weeksBefore?: number } = {}
): Promise<number> => {
  const today = await ports.today()
  const all = await ports.goalEvents()
  const ahead = all.filter(({ date }) => date >= today)
  const recapped = daysBefore(today, RECAP_DAYS)
  await ports.forecasts.keepOnly(
    all.filter(({ date }) => date > recapped).map(({ id }) => id)
  )
  if (ahead.length === 0) return 0
  const days = Array.from({ length: weeksBefore + 1 }, (_, i) =>
    daysBefore(today, 7 * (weeksBefore - i))
  )
  const sources = await ports.sourcesFor(days[0] ?? today, today)
  const worked = days.flatMap((day) =>
    ahead.map((goalEvent) => {
      const input = forecastInputOf(sources, day, goalEvent)
      const { plan: _plan, ...kept } = input
      return {
        goalEventId: goalEvent.id,
        weekOf: weekOf(day),
        day,
        input: kept,
        seasonPlanVersionId: sources.plan?.versionId ?? null,
        forecast: forecastGoalEvent(input),
      }
    })
  )
  await ports.forecasts.store(worked)
  return worked.length
}
