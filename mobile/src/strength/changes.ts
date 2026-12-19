import type {
  ExerciseEdit,
  ListedExercise as PhoneListedExercise,
  PlannedExercise,
} from '@repo/contracts'
import {
  baseOf,
  changesNothing,
  type EditContext,
  type EditedExercise,
  editExercises,
  eachOf,
  type ExerciseEditRefusal,
  fitsWeek,
  type ListedExercise,
  REPS_IN_RESERVE,
  sessionLoad,
  type StrengthExercise,
  unchanged,
  type WeekLoad,
} from '@repo/strength'

import { exerciseNameOf } from '@/plan/workout'

/** The key a planned exercise goes by in a change, as TrainWise names it: `hevy:` and its ID for one from the Exercise List. */
export const keyOf = (exercise: PlannedExercise): string =>
  exercise.hevyTemplateId !== undefined && exercise.sizedFrom !== undefined
    ? `hevy:${exercise.hevyTemplateId}`
    : exercise.exercise

/** A planned exercise as the shared rules read it. */
export const strengthOf = (exercise: PlannedExercise): StrengthExercise => ({
  exercise: keyOf(exercise),
  name: exercise.name ?? exerciseNameOf(exercise.exercise),
  sets: exercise.sets,
  set:
    exercise.reps !== null
      ? { reps: exercise.reps, seconds: null }
      : { reps: null, seconds: exercise.seconds ?? 0 },
  eachSide: exercise.eachSide,
  restSeconds: exercise.restSeconds,
  weighted: exercise.kilograms !== null || exercise.repsInReserve !== null,
  ...(exercise.sizedFrom === undefined
    ? {}
    : { sizedFrom: exercise.sizedFrom }),
})

/** An exercise of the phone's Exercise List as the shared rules read it. */
export const listedOf = (exercise: PhoneListedExercise): ListedExercise => ({
  hevyTemplateId: exercise.id,
  title: exercise.title,
  type: exercise.type,
  primaryMuscleGroup: exercise.primaryMuscleGroup,
  equipment: exercise.equipment,
})

/**
 * An exercise as the Athlete changed it, as the phone shows it until
 * TrainWise sends its own: one left as planned stays so, one with the same
 * reps keeps its weight, and any other weighted one asks for reps in
 * reserve, since only TrainWise weighs from the strength history.
 */
const plannedOf = (
  { exercise, edit }: EditedExercise,
  planned: readonly PlannedExercise[]
): PlannedExercise => {
  const kept = planned.find((each) => keyOf(each) === edit.from)
  if (kept !== undefined && edit.to === null && edit.each === null)
    return { ...kept, sets: exercise.sets }
  const listed = exercise.sizedFrom !== undefined
  const kilograms =
    kept !== undefined &&
    edit.to === null &&
    edit.each === eachOf(strengthOf(kept).set)
      ? kept.kilograms
      : null
  return {
    exercise: listed
      ? exercise.name.trim().replaceAll(/\s+/g, '-').slice(0, 64)
      : exercise.exercise,
    ...(listed
      ? {
          name: exercise.name,
          hevyTemplateId: exercise.exercise.slice('hevy:'.length),
          sizedFrom: exercise.sizedFrom,
        }
      : {}),
    sets: exercise.sets,
    reps: exercise.set.reps,
    seconds: exercise.set.seconds,
    eachSide: exercise.eachSide,
    restSeconds: exercise.restSeconds,
    kilograms,
    repsInReserve:
      exercise.weighted && kilograms === null ? REPS_IN_RESERVE : null,
  }
}

/** What a strength Workout and its Week hold, the Athlete's own changes included, for changing it. */
export interface ChangeFacts {
  /** Its exercises as the plan has them, before any change of the Athlete's. */
  readonly planned: readonly PlannedExercise[]
  readonly minutes: number
  /** Its Training Load as the plan has it. */
  readonly plannedLoad: number
  /** Its Training Load now, with the Athlete's change. */
  readonly load: number
  readonly week: WeekLoad
  readonly context: EditContext
}

export type ExerciseChangeOutcome =
  /** Every exercise as planned again, so there is no change to keep. */
  | { readonly kind: 'as-planned' }
  | {
      readonly kind: 'changed'
      readonly base: string
      readonly changed: PlannedExercise[]
      readonly trainingLoad: number
      readonly edited: readonly EditedExercise[]
    }
  | { readonly kind: 'refused'; readonly refusal: ExerciseEditRefusal }
  /** It would take the Week past what its plan allows. */
  | { readonly kind: 'over-week'; readonly trainingLoad: number }

/** The Workout with the Athlete's edits, by the rules TrainWise checks them by again. */
export const changeExercises = (
  facts: ChangeFacts,
  edits: readonly ExerciseEdit[]
): ExerciseChangeOutcome => {
  const asPlanned = facts.planned.map(strengthOf)
  const edited = editExercises(asPlanned, facts.minutes, edits, facts.context)
  if ('refused' in edited) return { kind: 'refused', refusal: edited.refused }
  if (changesNothing(asPlanned, edits)) return { kind: 'as-planned' }
  const trainingLoad = sessionLoad(facts.plannedLoad, edited)
  if (!fitsWeek(facts.week, facts.load, trainingLoad))
    return { kind: 'over-week', trainingLoad }
  return {
    kind: 'changed',
    base: baseOf(asPlanned),
    changed: edited.map((each) => plannedOf(each, facts.planned)),
    trainingLoad,
    edited,
  }
}

/** The edits a Workout holds now: the Athlete's change, or every exercise as planned. */
export const editsOf = (
  planned: readonly PlannedExercise[],
  change: { readonly edits: readonly ExerciseEdit[] } | undefined
): ExerciseEdit[] =>
  change === undefined
    ? planned.map((each) => unchanged(keyOf(each)))
    : [...change.edits]
