import type {
  ExerciseEdit,
  PlannedExercise,
  PlannedPhase,
} from '@repo/contracts'
import { baseOf } from '@repo/strength'

import { strengthOf } from './changes'

/** One of the Athlete's own changes to a strength Workout, as the phone keeps it. */
export interface StoredExerciseChange {
  readonly workoutId: string
  readonly base: string
  readonly edits: readonly ExerciseEdit[]
  readonly changed: readonly PlannedExercise[]
  readonly trainingLoad: number
}

/** What a strength Workout's planned exercises were, as a change records them, so a plan that plans them otherwise drops it. */
export const baseOfExercises = (
  exercises: readonly PlannedExercise[]
): string => baseOf(exercises.map(strengthOf))

/** The Workouts of a Version, by ID, that hold the Athlete's own change, as `withExerciseChanges` makes it. */
export const ownChangesIn = (
  version: Parameters<typeof withExerciseChanges>[0],
  changes: readonly StoredExerciseChange[]
): ReadonlySet<string> => {
  const bases = new Map(changes.map(({ workoutId, base }) => [workoutId, base]))
  return new Set(
    version.phases
      .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
      .flatMap(({ id, sport, exerciseList }) => {
        const planned = version.exerciseLists[exerciseList ?? -1]
        return id !== undefined &&
          sport === 'strength' &&
          planned !== undefined &&
          bases.get(id) === baseOfExercises(planned)
          ? [id]
          : []
      })
  )
}

/**
 * A Version with the Athlete's own changes made to each Workout they name,
 * while it still holds the exercises they were made from, as TrainWise
 * makes them: the changed exercises in place of the planned, and the
 * Workout's and its Week's Training Load moved with them.
 */
export const withExerciseChanges = <
  V extends {
    readonly phases: readonly PlannedPhase[]
    readonly exerciseLists: readonly (readonly PlannedExercise[])[]
  },
>(
  version: V,
  changes: readonly StoredExerciseChange[]
): V => {
  if (changes.length === 0) return version
  const byId = new Map(changes.map((change) => [change.workoutId, change]))
  const lists = [...version.exerciseLists]
  const phases = version.phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) => {
      let moved = 0
      const workouts = week.workouts.map((workout) => {
        const change =
          workout.id === undefined ? undefined : byId.get(workout.id)
        const planned =
          workout.exerciseList === undefined
            ? undefined
            : version.exerciseLists[workout.exerciseList]
        if (
          change === undefined ||
          planned === undefined ||
          workout.sport !== 'strength' ||
          baseOfExercises(planned) !== change.base
        )
          return workout
        lists.push(change.changed)
        moved += change.trainingLoad - (workout.trainingLoad ?? 0)
        return {
          ...workout,
          exerciseList: lists.length - 1,
          trainingLoad: change.trainingLoad,
        }
      })
      return { ...week, workouts, trainingLoad: week.trainingLoad + moved }
    }),
  }))
  return { ...version, phases, exerciseLists: lists }
}
