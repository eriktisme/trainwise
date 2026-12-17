import { eq, isNull } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { workoutReviews } from './tables'

/** Marks the Workout Review of an Activity read or dismissed as of `at`, adding its row the first time; a time already set stays. */
export const markWorkoutReview = async (
  { tx, athleteId }: AthleteScope,
  activityId: string,
  done: 'read' | 'dismissed',
  at: Date
): Promise<void> => {
  const column = done === 'read' ? 'readAt' : 'dismissedAt'
  await tx
    .insert(workoutReviews)
    .values({ activityId, athleteId, [column]: at })
    .onConflictDoUpdate({
      target: [workoutReviews.athleteId, workoutReviews.activityId],
      set: { [column]: at },
      setWhere: isNull(workoutReviews[column]),
    })
}

/** Every Workout Review the Athlete read or dismissed. */
export const workoutReviewsOf = async ({ tx, athleteId }: AthleteScope) =>
  tx
    .select({
      activityId: workoutReviews.activityId,
      readAt: workoutReviews.readAt,
      dismissedAt: workoutReviews.dismissedAt,
    })
    .from(workoutReviews)
    .where(eq(workoutReviews.athleteId, athleteId))
