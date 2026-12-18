import { asc, eq, min } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { HevyExerciseTemplate } from '../domain/exercise-list'
import { hevyExercises } from './tables'

/** The copy of the Exercise List of the one Athlete the repository was made for. */
export const postgresExerciseList = ({ tx, athleteId }: AthleteScope) => ({
  list: (): Promise<HevyExerciseTemplate[]> =>
    tx
      .select({
        id: hevyExercises.exerciseTemplateId,
        title: hevyExercises.title,
        type: hevyExercises.type,
        primaryMuscleGroup: hevyExercises.primaryMuscleGroup,
        secondaryMuscleGroups: hevyExercises.secondaryMuscleGroups,
        equipment: hevyExercises.equipment,
        isCustom: hevyExercises.isCustom,
      })
      .from(hevyExercises)
      .where(eq(hevyExercises.athleteId, athleteId))
      .orderBy(asc(hevyExercises.title)),
  /** When the copy was read from Hevy, or null with none. */
  fetchedAt: async (): Promise<Date | null> => {
    const [row] = await tx
      .select({ at: min(hevyExercises.fetchedAt) })
      .from(hevyExercises)
      .where(eq(hevyExercises.athleteId, athleteId))
    return row?.at ?? null
  },
  replace: async (
    templates: readonly HevyExerciseTemplate[],
    at: Date
  ): Promise<void> => {
    await tx.delete(hevyExercises).where(eq(hevyExercises.athleteId, athleteId))
    // In batches, so a long list stays under Postgres's limit on parameters in one statement.
    for (let from = 0; from < templates.length; from += 500)
      await tx.insert(hevyExercises).values(
        templates.slice(from, from + 500).map((each) => ({
          athleteId,
          exerciseTemplateId: each.id,
          title: each.title,
          type: each.type,
          primaryMuscleGroup: each.primaryMuscleGroup,
          secondaryMuscleGroups: [...each.secondaryMuscleGroups],
          equipment: each.equipment,
          isCustom: each.isCustom,
          fetchedAt: at,
        }))
      )
  },
  forget: async (): Promise<void> => {
    await tx.delete(hevyExercises).where(eq(hevyExercises.athleteId, athleteId))
  },
})
