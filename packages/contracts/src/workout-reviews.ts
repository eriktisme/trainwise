import { z } from 'zod'

/** The most Workout Reviews one Update says anything about: those read or dismissed. */
export const MOST_WORKOUT_REVIEWS = 10_000

/**
 * The payload of the Commands that mark the Workout Review of an Activity
 * read, or dismiss it, on every phone, by the Activity's ID; either takes
 * it out of what waits for the Athlete, and it stays with the Activity.
 */
export const WorkoutReviewCommand = z.object({ activityId: z.uuid() })

export type WorkoutReviewCommand = z.infer<typeof WorkoutReviewCommand>

/** What the Athlete did with one Workout Review, as an Update carries it, each as when they first did it. */
export const WorkoutReviewState = z.object({
  activityId: z.uuid(),
  readAt: z.iso.datetime().nullable(),
  dismissedAt: z.iso.datetime().nullable(),
})

export type WorkoutReviewState = z.infer<typeof WorkoutReviewState>
