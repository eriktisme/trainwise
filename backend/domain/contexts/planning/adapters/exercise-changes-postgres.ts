import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesExerciseChanges } from '../app/exercise-edits'
import { exerciseChanges } from './tables'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesExerciseChanges = ({
  tx,
  athleteId,
}: AthleteScope): AthletesExerciseChanges => ({
  list: async () =>
    tx
      .select({
        workoutId: exerciseChanges.workoutId,
        date: exerciseChanges.date,
        base: exerciseChanges.base,
        edits: exerciseChanges.edits,
        changed: exerciseChanges.changed,
        trainingLoad: exerciseChanges.trainingLoad,
        changedAt: exerciseChanges.changedAt,
      })
      .from(exerciseChanges)
      .where(eq(exerciseChanges.athleteId, athleteId)),
  save: async (change) => {
    const { date, base, edits, changed, trainingLoad, changedAt } = change
    await tx
      .insert(exerciseChanges)
      .values({ athleteId, ...change })
      .onConflictDoUpdate({
        target: [exerciseChanges.athleteId, exerciseChanges.workoutId],
        set: { date, base, edits, changed, trainingLoad, changedAt },
      })
  },
  remove: async (workoutId) => {
    await tx
      .delete(exerciseChanges)
      .where(
        and(
          eq(exerciseChanges.athleteId, athleteId),
          eq(exerciseChanges.workoutId, workoutId)
        )
      )
  },
})
