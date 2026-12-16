import { WeeklyReview as PhoneWeeklyReview } from '@repo/contracts'

import type { Insight } from '@/domain/contexts/coaching'
import type { WeeklyReview } from '@/domain/contexts/planning'
import { log } from '@/domain/platform/log'

import { insightsForPhone } from './insights'

/** The Weekly Review as the phone keeps it, with the smaller Wins of its Week, or null with none. */
export const weeklyReviewForPhone = (
  review: WeeklyReview | null,
  wins: readonly Insight[]
): PhoneWeeklyReview | null => {
  if (review === null) return null
  const parsed = PhoneWeeklyReview.safeParse({
    id: review.id,
    weekOf: review.week.weekOf,
    kept: review.week.kept,
    plannedLoad: Math.round(review.week.plannedLoad),
    doneLoad: Math.round(review.week.doneLoad),
    phase: review.phase,
    wins: insightsForPhone(wins),
    forecasts: review.forecasts,
    ahead: review.ahead,
  })
  if (parsed.success) return parsed.data
  // One the phone could not read would stop every Update it is in, so it is never sent.
  log({
    service: 'api',
    event: 'weekly review not sent',
    reason: parsed.error.issues
      .slice(0, 3)
      .map(({ path }) => path.join('.'))
      .join(' '),
  })
  return null
}
