import { z } from 'zod'

import { PlannedExercise } from './season-plans'

/** The most exercises the phone keeps of an Exercise List; Hevy's built-in list holds about 450. */
export const MOST_LISTED_EXERCISES = 3000

/** One exercise of the Athlete's Exercise List in Hevy, as Hevy says it. */
export const ListedExercise = z.object({
  /** Hevy's exercise template ID. */
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(200),
  /** Such as `weight_reps` or `duration`; open, since Hevy's list uses more than its spec names. */
  type: z.string().min(1).max(64),
  primaryMuscleGroup: z.string().min(1).max(64),
  secondaryMuscleGroups: z.array(z.string().min(1).max(64)).max(20),
  equipment: z.string().min(1).max(64),
  /** One the Athlete made themselves in Hevy. */
  isCustom: z.boolean(),
})

export type ListedExercise = z.infer<typeof ListedExercise>

/** The Athlete's copy of their Exercise List, which the phone searches with no signal. */
export const ExerciseList = z.object({
  /** When TrainWise last read it from Hevy, which the phone sends back so an unchanged list is not sent again. */
  readAt: z.iso.datetime(),
  exercises: z.array(ListedExercise).max(MOST_LISTED_EXERCISES),
})

export type ExerciseList = z.infer<typeof ExerciseList>

/** The query parameter a phone names the `readAt` of the Exercise List it holds in, so an Update leaves it out while it matches. */
export const EXERCISE_LIST_PARAMETER = 'exerciseList'

/**
 * One planned exercise as the Athlete changed it, by the key it was planned
 * under: its catalogue key, or `hevy:` and the Hevy ID for one from the
 * Exercise List. Null keeps what was planned.
 */
export const ExerciseEdit = z.object({
  from: z.string().min(1).max(80),
  /** The Hevy ID of an exercise from the Athlete's Exercise List swapped in for it. */
  to: z.string().min(1).max(64).nullable(),
  sets: z.int().positive().max(20).nullable(),
  /** The reps of each set, or the seconds of a hold. */
  each: z.int().positive().max(600).nullable(),
})

export type ExerciseEdit = z.infer<typeof ExerciseEdit>

/**
 * The payload of the command that changes one strength Workout's exercises
 * as the Athlete's own change, at once and with no Proposal: every planned
 * exercise once, in the order the Athlete wants them. The edits replace any
 * the Workout had, so all of them as planned puts it back.
 */
export const ChangeWorkoutExercises = z.object({
  workoutId: z.uuid(),
  exercises: z.array(ExerciseEdit).min(1).max(10),
})

export type ChangeWorkoutExercises = z.infer<typeof ChangeWorkoutExercises>

/** The Athlete's own change to one strength Workout, as TrainWise holds it. */
export const ExerciseChange = z.object({
  workoutId: z.uuid(),
  /** The exercises as planned when the Athlete changed them, by key, sets and reps, so a newer plan that plans them otherwise drops the change. */
  base: z.string().min(1).max(2000),
  exercises: z.array(ExerciseEdit).min(1).max(10),
  /** The exercises as changed, sized by the Training Engine's rules. */
  changed: z.array(PlannedExercise).min(1).max(10),
  /** The Workout's Training Load once changed. */
  trainingLoad: z.number().nonnegative(),
  changedAt: z.iso.datetime(),
})

export type ExerciseChange = z.infer<typeof ExerciseChange>

/** Whether the Athlete likes or avoids an exercise: one or the other. */
export const ExerciseMarkKind = z.enum(['like', 'avoid'])

export type ExerciseMarkKind = z.infer<typeof ExerciseMarkKind>

/** Likes or avoids an exercise of the Athlete's Exercise List by its Hevy ID, or clears its mark with null; it drafts nothing until the app asks. */
export const MarkExercise = z.object({
  hevyTemplateId: z.string().min(1).max(64),
  mark: ExerciseMarkKind.nullable(),
})

export type MarkExercise = z.infer<typeof MarkExercise>

/** An exercise the Athlete likes or avoids, as their Exercise List had it when marked. */
export const ExerciseMark = z.object({
  hevyTemplateId: z.string().min(1).max(64),
  mark: ExerciseMarkKind,
  title: z.string().min(1).max(200),
  primaryMuscleGroup: z.string().min(1).max(64),
  equipment: z.string().min(1).max(64),
  markedAt: z.iso.datetime(),
})

export type ExerciseMark = z.infer<typeof ExerciseMark>

/** The most marks an Update carries; far more than a session has places. */
export const MOST_EXERCISE_MARKS = 200
