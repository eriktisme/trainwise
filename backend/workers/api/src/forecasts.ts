import { Forecast as PhoneForecast } from '@repo/contracts'

import type { GoalEventForecast } from '@/domain/contexts/planning'
import { log } from '@/domain/platform/log'

/** Each Goal Event's Forecast as the phone keeps it, with its weekly history and how the current Phase moved it. */
export const forecastsForPhone = (
  forecasts: readonly GoalEventForecast[]
): PhoneForecast[] =>
  forecasts.flatMap(({ goalEventId, day, forecast, history, phase }) => {
    const parsed = PhoneForecast.safeParse({
      goalEventId,
      day,
      confidence: forecast.confidence,
      today: forecast.kind === 'range' ? forecast.today : null,
      onTheDay: forecast.kind === 'range' ? forecast.onTheDay : null,
      targets: forecast.kind === 'range' ? forecast.targets : [],
      factors: forecast.factors,
      gaps: forecast.gaps,
      improvements: forecast.improvements,
      history,
      phase,
      judgement: forecast.judgement ?? null,
    })
    if (parsed.success) return [parsed.data]
    // One the phone could not read would stop every Update it is in, so it is never sent.
    log({
      service: 'api',
      event: 'forecast not sent',
      reason: parsed.error.issues
        .slice(0, 3)
        .map(({ path }) => path.join('.'))
        .join(' '),
    })
    return []
  })
