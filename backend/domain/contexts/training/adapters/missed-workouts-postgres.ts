import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { MissedReason } from '../app/ports'
import { missedWorkouts } from './tables'

/** Gives a Missed Workout the reasons planning answered it with, such as `skipped`; one no longer missed is left alone. */
export const noteMissedWorkout = async (
  { tx, athleteId }: AthleteScope,
  workoutId: string,
  reasons: readonly MissedReason[]
): Promise<void> => {
  await tx
    .update(missedWorkouts)
    .set({ reasons })
    .where(
      and(
        eq(missedWorkouts.athleteId, athleteId),
        eq(missedWorkouts.workoutId, workoutId)
      )
    )
}
