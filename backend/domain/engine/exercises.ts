import {
  type CatalogueExercise,
  type EditedExercise,
  EXERCISES,
  type ExercisePrescription,
  REPS_IN_RESERVE,
  type StrengthExercise,
} from '@repo/strength'

import type { StrengthHistory } from './inputs'
import type { Exercise, ExerciseSet, StrengthWorkout, Weight } from './plan'

export {
  catalogueKeyOf,
  closestExercise,
  closestExercises,
  EXERCISES,
  type CatalogueExercise,
  type ExerciseKey,
  type ExercisePrescription,
  type ListedExercise,
  listedKeyOf,
  listedOf,
  REPS_IN_RESERVE,
  takesWeight,
} from '@repo/strength'

/** The smallest step a gym's plates and dumbbells usually allow. */
const WEIGHT_STEP_KG = 2.5

/** Sets of more reps than this say too little about the heaviest weight, so they set none. */
export const MOST_REPS_TO_ESTIMATE = 10

// Epley's estimate (1985) of the most the Athlete could lift once; a single is what it is, which Epley overstates.
const oneRepMax = (kilograms: number, reps: number): number =>
  reps === 1 ? kilograms : kilograms * (1 + reps / 30)

/*
 * The weight that leaves the same reps in reserve as the cue would, from the
 * best set of 1 to 10 reps the history holds, rounded down to the next plate
 * and never more than the heaviest of those sets, so a light set of many reps
 * never sets it and the estimate never asks for a weight not yet lifted.
 * Without history it is a cue, reps in reserve as Helms and others (2016)
 * describe it: a number the Athlete never lifted could be far too heavy.
 */
export const weightFor = (
  exercise: string,
  set: ExerciseSet,
  history: StrengthHistory
): Weight => {
  const cue: Weight = { kind: 'reps-in-reserve', reps: REPS_IN_RESERVE }
  const lifts = history.filter(
    (each) =>
      each.exercise === exercise &&
      each.reps >= 1 &&
      each.reps <= MOST_REPS_TO_ESTIMATE
  )
  const { reps } = set
  if (reps === null || lifts.length === 0) return cue
  const best = Math.max(
    ...lifts.map((each) => oneRepMax(each.kilograms, each.reps))
  )
  const heaviest = Math.max(...lifts.map((each) => each.kilograms))
  const kilograms =
    Math.floor(
      Math.min(heaviest, best / (1 + (reps + REPS_IN_RESERVE) / 30)) /
        WEIGHT_STEP_KG
    ) * WEIGHT_STEP_KG
  // Also catches a set of no or negative weight, which plans nothing to lift.
  return kilograms > 0 ? { kind: 'kilograms', kilograms } : cue
}

/** A strength Workout's exercises, or null for one an engine before 1.3.0 planned, which held them as text. */
export const exercisesOf = (
  workout: StrengthWorkout
): readonly Exercise[] | null => {
  const { exercises } = workout
  return exercises.every(
    (each: Exercise | string): each is Exercise => typeof each !== 'string'
  )
    ? exercises
    : null
}

/** Each exercise of a strength or mobility Workout, with its sets and the weight from the Athlete's history. */
export const exercisesFor = (
  prescriptions: readonly ExercisePrescription[],
  history: StrengthHistory
): Exercise[] =>
  prescriptions.map((prescription) => {
    const { name, hevyTemplateId, weighted } = EXERCISES[prescription.exercise]
    return {
      exercise: prescription.exercise,
      name,
      hevyTemplateId,
      sets: Array.from({ length: prescription.sets }, () => prescription.set),
      eachSide: prescription.eachSide,
      restSeconds: prescription.restSeconds,
      weight: weighted
        ? weightFor(prescription.exercise, prescription.set, history)
        : null,
    }
  })

/** A planned Exercise as the phone and the server change it, every set alike, as every template's are. */
export const strengthExerciseOf = (exercise: Exercise): StrengthExercise => ({
  exercise: exercise.exercise,
  name: exercise.name,
  sets: exercise.sets.length,
  set: exercise.sets[0] ?? { reps: null, seconds: 0 },
  eachSide: exercise.eachSide,
  restSeconds: exercise.restSeconds,
  weighted: exercise.weight !== null,
  ...(exercise.sizedFrom === undefined
    ? {}
    : { sizedFrom: exercise.sizedFrom }),
})

/**
 * The Exercises the Athlete's own change makes: one they left as planned
 * stays exactly so, any other gets its weight from the strength history for
 * its sets and reps, as a planned one does.
 */
export const exercisesEdited = (
  planned: readonly Exercise[],
  edited: readonly EditedExercise[],
  history: StrengthHistory
): Exercise[] =>
  edited.map(({ exercise, edit }) => {
    const kept = planned.find((each) => each.exercise === edit.from)
    if (
      kept !== undefined &&
      edit.to === null &&
      edit.sets === null &&
      edit.each === null
    )
      return kept
    const own: CatalogueExercise | undefined = (
      EXERCISES as Record<string, CatalogueExercise>
    )[exercise.exercise]
    const { exercise: key, name, sets, set, eachSide, restSeconds } = exercise
    return {
      exercise: key,
      name,
      hevyTemplateId: key.startsWith('hevy:')
        ? key.slice('hevy:'.length)
        : (own?.hevyTemplateId ?? null),
      sets: Array.from({ length: sets }, () => set),
      eachSide,
      restSeconds,
      weight: exercise.weighted ? weightFor(key, set, history) : null,
      ...(exercise.sizedFrom === undefined
        ? {}
        : { sizedFrom: exercise.sizedFrom }),
    }
  })
