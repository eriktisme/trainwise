import type { Forecast } from '@repo/contracts'
import { and, eq, ne } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export type ForecastRow = typeof schema.forecasts.$inferSelect

/**
 * Replaces the Forecasts with the last Update page's, which carries one for
 * every Goal Event not yet past, so a removed or passed one's goes too.
 */
export const replaceForecasts = (
  tx: PhoneDatabase,
  given: readonly Forecast[]
): void => {
  clearTable(tx, schema.forecasts)
  for (const forecast of given)
    tx.insert(schema.forecasts)
      .values({
        goalEventId: forecast.goalEventId,
        day: forecast.day,
        confidence: forecast.confidence,
        today: forecast.today,
        onTheDay: forecast.onTheDay,
        targets: forecast.targets,
        factors: forecast.factors,
        gaps: forecast.gaps,
        improvements: forecast.improvements,
        history: forecast.history,
        phase: forecast.phase ?? null,
        judgement: forecast.judgement ?? null,
      })
      .run()
}

export const FORECAST_TABLES = [schema.forecasts, schema.outbox]

export const readForecasts = (db: PhoneDatabase): ForecastRow[] =>
  db.select().from(schema.forecasts).all()

/** A Goal Event's Forecast on the phone: its row, none yet, or being worked out again after a change still on its way. */
export type ForecastState = ForecastRow | 'changed' | undefined

/**
 * Each Goal Event's Forecast, by id. One whose change is still in the
 * outbox, waiting or sent but not yet brought back by an Update, reads as
 * 'changed', since its stored Forecast is for the Goal Event as it was;
 * one with none stored stays none yet.
 */
export const readForecastStates = (
  db: PhoneDatabase
): ReadonlyMap<string, ForecastState> => {
  const changed = db
    .select({ payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.name, 'changeGoalEvent'),
        ne(schema.outbox.status, 'refused')
      )
    )
    .all()
    .flatMap(({ payload }) => {
      const id = (payload as { readonly id?: unknown }).id
      return typeof id === 'string' ? [id] : []
    })
  // One with no Forecast yet has nothing to work out again, so it stays none yet.
  const states = new Map<string, ForecastState>(
    readForecasts(db).map((row) => [row.goalEventId, row] as const)
  )
  for (const id of changed) if (states.has(id)) states.set(id, 'changed')
  return states
}
