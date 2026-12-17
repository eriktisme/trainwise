import type { PhoneDatabase } from '@/update/update'
import { readReviewInputs } from '@/workout-reviews/rows'
import { workoutReviewViews } from '@/workout-reviews/view'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notifier, tell } from './notice'

/**
 * Tells the Athlete once of each Workout Review the Coach wrote, as `tell`
 * describes and their Coach Settings allow, opening it. One read or
 * dismissed, on this phone or another, no longer waits, so it never
 * notifies, and its Notification goes once the phone no longer holds it.
 */
export const tellOfWorkoutReviews = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> => {
  const reviews = workoutReviewViews({ ...readReviewInputs(db), today: now })
  const settings = readCoachSettings(db)
  return tell(
    db,
    notifier,
    'workout-review',
    reviews
      .filter(({ waiting }) => waiting)
      .map(({ activityId, workout, headline }) => ({
        id: activityId,
        title: `Workout Review · ${workout}`,
        body: headline,
        url: `/workout-review/${activityId}`,
      })),
    reviews.map(({ activityId }) => activityId),
    {
      notify: notifies(settings).workoutReview,
      heldUntil: heldUntil(settings, now),
    }
  )
}
