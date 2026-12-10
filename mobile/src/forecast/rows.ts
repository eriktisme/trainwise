import type { Forecast } from '@repo/contracts'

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
      })
      .run()
}

export const FORECAST_TABLES = [schema.forecasts]

export const readForecasts = (db: PhoneDatabase): ForecastRow[] =>
  db.select().from(schema.forecasts).all()
