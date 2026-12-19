import { baseOf, type ExerciseEdit } from '@repo/strength'

import {
  type Exercise,
  exercisesOf,
  type SeasonPlan,
  strengthExerciseOf,
  type Workout,
} from '@/domain/engine'

import { keyedWorkoutsOf } from './workouts'

/** The Athlete's own change to one strength Workout's Exercises, as it is kept. */
export interface ExerciseChange {
  readonly workoutId: string
  readonly date: string
  /** The Exercises as planned when changed, from `baseOf`. */
  readonly base: string
  readonly edits: readonly ExerciseEdit[]
  readonly changed: readonly Exercise[]
  readonly trainingLoad: number
  readonly changedAt: Date
}

/** What a strength Workout's Exercises are, as `baseOf` names them, or null for any other Workout. */
export const baseOfWorkout = (workout: Workout): string | null => {
  if (workout.kind !== 'strength') return null
  const exercises = exercisesOf(workout)
  return exercises === null ? null : baseOf(exercises.map(strengthExerciseOf))
}

/**
 * The plan with each of the Athlete's own changes made to the Workout it
 * names, while that Workout still holds the Exercises it was changed from,
 * so a Version that plans it otherwise drops the change and one that plans
 * it alike keeps it. Each changed Workout says so, and its Week's Training
 * Load moves with it.
 */
export const withExerciseChanges = (
  plan: SeasonPlan,
  changes: readonly ExerciseChange[],
  idOf: (key: string) => string
): SeasonPlan => {
  if (changes.length === 0) return plan
  const byId = new Map(changes.map((each) => [each.workoutId, each]))
  const keyOf = new Map(
    keyedWorkoutsOf(plan).map(({ key, workout }) => [workout, key])
  )
  const changedOf = (workout: Workout): Workout => {
    const key = keyOf.get(workout)
    const change = key === undefined ? undefined : byId.get(idOf(key))
    if (
      change === undefined ||
      workout.kind !== 'strength' ||
      baseOfWorkout(workout) !== change.base
    )
      return workout
    return {
      ...workout,
      exercises: change.changed,
      trainingLoad: change.trainingLoad,
      reasons: [...workout.reasons, { code: 'exercises-yours', params: {} }],
    }
  }
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.map((week) => {
        const workouts = week.workouts.map(changedOf)
        const moved = workouts.reduce(
          (sum, workout, i) =>
            workout.kind === 'strength'
              ? sum +
                workout.trainingLoad -
                (week.workouts[i] as typeof workout).trainingLoad
              : sum,
          0
        )
        return moved === 0 && workouts.every((w, i) => w === week.workouts[i])
          ? week
          : { ...week, workouts, trainingLoad: week.trainingLoad + moved }
      }),
    })),
  }
}
