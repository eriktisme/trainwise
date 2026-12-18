import type { StrengthHistory } from './inputs'
import type { Exercise, ExerciseSet, StrengthWorkout, Weight } from './plan'

export interface CatalogueExercise {
  readonly name: string
  /** Hevy's built-in exercise template, as `exercise_template_id`; null for a mobility Exercise, which is never sent to Hevy. */
  readonly hevyTemplateId: string | null
  /** Whether it is done with a weight, which takes a gym; a plank and every bodyweight exercise are not. */
  readonly weighted: boolean
}

/*
 * The exercises the strength Workout Templates use, keyed by a TrainWise key
 * that never changes. Hevy's IDs come from its own exercise list in
 * github.com/hevyapp/hevy-gpt, and two exports of GET /v1/exercise_templates,
 * in github.com/johnson4601/AI_Fitness and
 * github.com/SleepyPlaytapus/hevy-custom-routines; the README says which.
 */
export const EXERCISES = {
  'back-squat': {
    name: 'Back squat',
    hevyTemplateId: 'D04AC939',
    weighted: true,
  },
  'romanian-deadlift': {
    name: 'Romanian deadlift',
    hevyTemplateId: '2B4B7310',
    weighted: true,
  },
  'split-squat': {
    name: 'Split squat',
    hevyTemplateId: '20C1A3CB',
    weighted: true,
  },
  'calf-raise': {
    name: 'Calf raise',
    hevyTemplateId: '6DA40660',
    weighted: true,
  },
  plank: { name: 'Plank', hevyTemplateId: 'C6C9B8A0', weighted: false },
  'bulgarian-split-squat': {
    name: 'Bulgarian split squat',
    hevyTemplateId: 'B5D3A742',
    weighted: false,
  },
  'single-leg-glute-bridge': {
    name: 'Single-leg glute bridge',
    hevyTemplateId: 'CBC0D834',
    weighted: false,
  },
  'single-leg-hip-thrust': {
    name: 'Single-leg hip thrust',
    hevyTemplateId: '487B3755',
    weighted: false,
  },
  'jump-squat': {
    name: 'Jump squat',
    hevyTemplateId: '70D4EBBF',
    weighted: false,
  },
  'push-up': { name: 'Push-up', hevyTemplateId: '392887AA', weighted: false },
  'single-leg-calf-raise': {
    name: 'Single-leg calf raise',
    hevyTemplateId: '238BA231',
    weighted: false,
  },
  'side-plank': {
    name: 'Side plank',
    hevyTemplateId: 'E3EDA509',
    weighted: false,
  },
  // For the full-body Templates; each ID is in hevy-gpt's list and both exports, except Inverted Row, which is in the two exports only.
  'dumbbell-bench-press': {
    name: 'Dumbbell bench press',
    hevyTemplateId: '3601968B',
    weighted: true,
  },
  'dumbbell-row': {
    name: 'Dumbbell row',
    hevyTemplateId: 'F1E57334',
    weighted: true,
  },
  'dumbbell-overhead-press': {
    name: 'Dumbbell overhead press',
    hevyTemplateId: '6AC96645',
    weighted: true,
  },
  'inverted-row': {
    name: 'Inverted row',
    hevyTemplateId: '425805F4',
    weighted: false,
  },
  'pike-push-up': {
    name: 'Pike push-up',
    hevyTemplateId: '0EFE8162',
    weighted: false,
  },
  // For the mobility Templates, each held for time; mobility stays on the phone, so none needs a Hevy ID.
  'hip-flexor-stretch': {
    name: 'Hip flexor stretch',
    hevyTemplateId: null,
    weighted: false,
  },
  'hamstring-stretch': {
    name: 'Hamstring stretch',
    hevyTemplateId: null,
    weighted: false,
  },
  'calf-stretch': {
    name: 'Calf stretch',
    hevyTemplateId: null,
    weighted: false,
  },
  'quad-stretch': {
    name: 'Quad stretch',
    hevyTemplateId: null,
    weighted: false,
  },
  'pigeon-stretch': {
    name: 'Pigeon stretch',
    hevyTemplateId: null,
    weighted: false,
  },
  'childs-pose': {
    name: 'Child’s pose',
    hevyTemplateId: null,
    weighted: false,
  },
} as const satisfies Record<string, CatalogueExercise>

export type ExerciseKey = keyof typeof EXERCISES

/** What a strength or mobility Workout Template asks of one exercise. */
export interface ExercisePrescription {
  readonly exercise: ExerciseKey
  readonly sets: number
  readonly set: ExerciseSet
  /** Each set done once on each side, such as a split squat on each leg. */
  readonly eachSide: boolean
  readonly restSeconds: number
}

/** The reps left in reserve when there is no history to set a weight from. */
export const REPS_IN_RESERVE = 2

/** The smallest step a gym's plates and dumbbells usually allow. */
const WEIGHT_STEP_KG = 2.5

/** Sets of more reps than this say too little about the heaviest weight, so they set none. */
export const MOST_REPS_TO_ESTIMATE = 10

// Epley's estimate of the most the Athlete could lift once; a single is what it is, which Epley overstates.
const oneRepMax = (kilograms: number, reps: number): number =>
  reps === 1 ? kilograms : kilograms * (1 + reps / 30)

/*
 * The weight that leaves the same reps in reserve as the cue would, from the
 * best set of 1 to 10 reps the history holds, rounded down to the next plate
 * and never more than the heaviest of those sets, so a light set of many reps
 * never sets it and the estimate never asks for a weight not yet lifted.
 */
const weightFor = (
  prescription: ExercisePrescription,
  history: StrengthHistory
): Weight => {
  const cue: Weight = { kind: 'reps-in-reserve', reps: REPS_IN_RESERVE }
  const lifts = history.filter(
    (each) =>
      each.exercise === prescription.exercise &&
      each.reps >= 1 &&
      each.reps <= MOST_REPS_TO_ESTIMATE
  )
  const { reps } = prescription.set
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
      weight: weighted ? weightFor(prescription, history) : null,
    }
  })
