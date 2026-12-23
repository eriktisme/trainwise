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

/*
 * The weight that leaves the same reps in reserve as the cue would, from the
 * best set of 1 to 10 reps, or of as many as planned, the history holds. Such
 * a set counts as done as planned, two reps in reserve, so doing it never
 * plans a lighter one; a single counts as the most the Athlete can lift.
 * Rounded down to a plate or a weight already lifted, and never more than the
 * heaviest of those sets, so the estimate never asks for a weight not yet
 * lifted. The estimate is Epley's (1985), who overstates a single.
 * Without history it is a cue, reps in reserve as Helms and others (2016)
 * describe it: a number the Athlete never lifted could be far too heavy.
 */
export const weightFor = (
  exercise: string,
  set: ExerciseSet,
  history: StrengthHistory
): Weight => {
  const cue: Weight = { kind: 'reps-in-reserve', reps: REPS_IN_RESERVE }
  const { reps } = set
  if (reps === null) return cue
  const most = Math.max(MOST_REPS_TO_ESTIMATE, reps)
  const lifts = history.filter(
    (each) => each.exercise === exercise && each.reps >= 1 && each.reps <= most
  )
  if (lifts.length === 0) return cue
  const share = 1 + (reps + REPS_IN_RESERVE) / 30
  const best = Math.max(
    ...lifts.map(({ kilograms, reps: done }) =>
      done === 1
        ? kilograms / share
        : (kilograms * (1 + (done + REPS_IN_RESERVE) / 30)) / share
    )
  )
  const heaviest = Math.max(...lifts.map((each) => each.kilograms))
  const plate =
    Math.floor(Math.min(heaviest, best) / WEIGHT_STEP_KG) * WEIGHT_STEP_KG
  // At least as many reps as planned already lifted it with, on whatever plates that gym has.
  const kilograms = Math.max(
    plate,
    ...lifts.filter((each) => each.reps >= reps).map((each) => each.kilograms)
  )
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
