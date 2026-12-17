import { readWaitingProposals } from '@/plan/proposals'
import type { PhoneDatabase } from '@/update/update'
import { readReviewInputs } from '@/workout-reviews/rows'
import {
  type WorkoutReviewView,
  workoutReviewViews,
} from '@/workout-reviews/view'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notifier, tell, toldWithout } from './notice'

// As long as a Weekly Review notifies for, about, so a phone catching up after a while never tells of old ones.
const RECENT_MS = 2 * 86_400_000

const notifying = (db: PhoneDatabase, now: Date): WorkoutReviewView[] =>
  workoutReviewViews({ ...readReviewInputs(db), today: now }).filter(
    ({ waiting, writtenAt }) =>
      waiting && now.getTime() - writtenAt.getTime() <= RECENT_MS
  )

/** The Workout Reviews that would notify, by the Proposal each drafted that still waits, so that Proposal's Notification tells of both. */
export const reviewsByProposal = (
  db: PhoneDatabase,
  now: Date
): Map<string, WorkoutReviewView> => {
  const waiting = new Set(readWaitingProposals(db).map(({ id }) => id))
  return new Map(
    notifying(db, now).flatMap((review) =>
      review.proposalIds
        .filter((id) => waiting.has(id))
        .map((id) => [id, review] as const)
    )
  )
}

/**
 * Tells the Athlete once of each Workout Review the Coach wrote in the last
 * two days, as `tell` describes and their Coach Settings allow, opening it.
 * One that drafted a Proposal still waiting is told by that Proposal's own
 * Notification, in the review's words, so it counts as told. One read or
 * dismissed, on this phone or another, no longer waits, so it never
 * notifies, and its Notification goes once the phone no longer holds it.
 */
export const tellOfWorkoutReviews = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> => {
  const riding = new Set(
    [...reviewsByProposal(db, now).values()].map(({ activityId }) => activityId)
  )
  toldWithout(db, 'workout-review', [...riding])
  const settings = readCoachSettings(db)
  return tell(
    db,
    notifier,
    'workout-review',
    notifying(db, now).map(({ activityId, workout, headline }) => ({
      id: activityId,
      title: `Workout Review · ${workout}`,
      body: headline,
      url: `/workout-review/${activityId}`,
    })),
    workoutReviewViews({ ...readReviewInputs(db), today: now }).map(
      ({ activityId }) => activityId
    ),
    {
      notify: notifies(settings).workoutReview,
      heldUntil: heldUntil(settings, now),
    }
  )
}
