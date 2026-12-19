import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesExerciseMarks } from '../app/exercise-marks'
import { exerciseMarks } from './tables'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesExerciseMarks = ({
  tx,
  athleteId,
}: AthleteScope): AthletesExerciseMarks & {
  readonly setInUse: (inUse: boolean) => Promise<void>
} => ({
  list: async () =>
    tx
      .select({
        hevyTemplateId: exerciseMarks.hevyTemplateId,
        mark: exerciseMarks.mark,
        title: exerciseMarks.title,
        type: exerciseMarks.type,
        primaryMuscleGroup: exerciseMarks.primaryMuscleGroup,
        equipment: exerciseMarks.equipment,
        markedAt: exerciseMarks.markedAt,
        inUse: exerciseMarks.inUse,
      })
      .from(exerciseMarks)
      .where(eq(exerciseMarks.athleteId, athleteId)),
  save: async (mark) => {
    const { mark: kind, title, type, primaryMuscleGroup, equipment } = mark
    await tx
      .insert(exerciseMarks)
      .values({ athleteId, ...mark })
      .onConflictDoUpdate({
        target: [exerciseMarks.athleteId, exerciseMarks.hevyTemplateId],
        set: {
          mark: kind,
          title,
          type,
          primaryMuscleGroup,
          equipment,
          markedAt: mark.markedAt,
          inUse: mark.inUse,
        },
      })
  },
  remove: async (hevyTemplateId) => {
    await tx
      .delete(exerciseMarks)
      .where(
        and(
          eq(exerciseMarks.athleteId, athleteId),
          eq(exerciseMarks.hevyTemplateId, hevyTemplateId)
        )
      )
  },
  setInUse: async (inUse) => {
    await tx
      .update(exerciseMarks)
      .set({ inUse })
      .where(eq(exerciseMarks.athleteId, athleteId))
  },
})
