import { dayOf } from '@/plan/days'
import type { PhoneDatabase } from '@/update/update'
import { readWeeklyReview } from '@/weekly-review/rows'
import { isCurrent } from '@/weekly-review/view'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notifier, tell } from './notice'

/**
 * Tells the Athlete once of each Weekly Review, as `tell` describes and
 * their Coach Settings allow, opening it; TrainWise makes one early on
 * Monday, so quiet hours bring it in the morning. One from a Week before
 * last, kept on a phone that was off for a while, never notifies.
 */
export const tellOfWeeklyReview = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> => {
  const review = readWeeklyReview(db)
  const settings = readCoachSettings(db)
  const current = review !== undefined && isCurrent(review, dayOf(now))
  return tell(
    db,
    notifier,
    'weekly-review',
    current
      ? [
          {
            id: review.id,
            title: 'Your Weekly Review',
            body: review.kept
              ? 'You kept last week. See how it went and what this week holds.'
              : 'Last week was lighter than planned. See how it went and what this week holds.',
            url: '/weekly-review',
          },
        ]
      : [],
    review === undefined ? [] : [review.id],
    {
      notify: notifies(settings).weeklyReview,
      heldUntil: heldUntil(settings, now),
    }
  )
}
