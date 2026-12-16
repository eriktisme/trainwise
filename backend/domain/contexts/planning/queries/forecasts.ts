import { sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'
import type {
  Forecast,
  ForecastConfidence,
  Phase,
  ResultRange,
} from '@/domain/engine'

import { forecasts, goalEvents } from '../adapters/tables'
import type { ForecastAtJudgement } from '../domain/kept-week'
import { type PhaseForecast, phaseForecastOf } from '../domain/phase-forecast'

/** The most weeks of a Forecast's history read back, two years, the furthest ahead a Goal Event may be. */
export const MOST_FORECAST_WEEKS = 104

/** How a Forecast stood at the end of one week: the last worked out in it. */
export interface ForecastWeek {
  /** The week's Monday. */
  readonly weekOf: string
  readonly day: string
  readonly confidence: ForecastConfidence
  /** Null when there was nothing to forecast from. */
  readonly today: ResultRange | null
  readonly onTheDay: ResultRange | null
}

/** A Goal Event's latest Forecast, the day it was worked out for, how it moved week by week, oldest first, ending with the latest, and how the current Phase moved it. */
export interface GoalEventForecast {
  readonly goalEventId: string
  readonly day: string
  readonly forecast: Forecast
  readonly history: readonly ForecastWeek[]
  /** Null outside every Phase of the current Season Plan. */
  readonly phase: PhaseForecast<ForecastWeek> | null
}

interface LatestRow extends Record<string, unknown> {
  readonly goal_event_id: string
  readonly day: string
  readonly forecast: Forecast
}

interface WeekRow extends Record<string, unknown> {
  readonly goal_event_id: string
  readonly week_of: string
  readonly day: string
  readonly confidence: ForecastConfidence
  readonly today: ResultRange | null
  readonly on_the_day: ResultRange | null
}

/*
 * The stored Forecast of each of the Athlete's Goal Events not yet past on
 * `today`, soonest first, with the last `MOST_FORECAST_WEEKS` weeks it was
 * kept for, and how the Phase of `phases` holding `today` moved it. Only the
 * parts of each week's Forecast a history shows are read, never the inputs.
 */
export const forecastsOf = async (
  { tx, athleteId }: AthleteScope,
  today: string,
  phases: readonly Phase[]
): Promise<GoalEventForecast[]> => {
  const ahead = sql`join ${goalEvents} g on g.id = f.goal_event_id and g.athlete_id = f.athlete_id
    where f.athlete_id = ${athleteId} and g.date >= ${today} and g.removed_at is null`
  const latest = await tx.execute<LatestRow>(sql`
    select distinct on (g.date, f.goal_event_id) f.goal_event_id, f.day::text as day, f.forecast
    from ${forecasts} f ${ahead}
    order by g.date, f.goal_event_id, f.week_of desc
  `)
  const weeks = await tx.execute<WeekRow>(sql`
    select f.goal_event_id, f.week_of::text as week_of, f.day::text as day,
      f.forecast->>'confidence' as confidence, f.forecast->'today' as today, f.forecast->'onTheDay' as on_the_day
    from ${forecasts} f ${ahead}
      and f.week_of > date_trunc('week', ${today}::date)::date - ${7 * MOST_FORECAST_WEEKS}::integer
    order by f.goal_event_id, f.week_of
  `)
  return latest.rows.map((row) => {
    const history = weeks.rows
      .filter(({ goal_event_id }) => goal_event_id === row.goal_event_id)
      .map((week) => ({
        weekOf: week.week_of,
        day: week.day,
        confidence: week.confidence,
        today: week.today,
        onTheDay: week.on_the_day,
      }))
    return {
      goalEventId: row.goal_event_id,
      day: row.day,
      forecast: row.forecast,
      history,
      phase: phaseForecastOf(phases, today, row.goal_event_id, history),
    }
  })
}

/** Each Goal Event's latest stored range of today, for one not yet past on `today`. */
export const latestTodayRangesOf = async (
  { tx, athleteId }: AthleteScope,
  today: string
): Promise<ForecastAtJudgement[]> =>
  (
    await tx.execute<{
      readonly goal_event_id: string
      readonly today: ResultRange | null
    }>(sql`
      select distinct on (f.goal_event_id) f.goal_event_id, f.forecast->'today' as today
      from ${forecasts} f join ${goalEvents} g on g.id = f.goal_event_id and g.athlete_id = f.athlete_id
      where f.athlete_id = ${athleteId} and g.date >= ${today} and g.removed_at is null
      order by f.goal_event_id, f.week_of desc
    `)
  ).rows.map((row) => ({ goalEventId: row.goal_event_id, today: row.today }))
