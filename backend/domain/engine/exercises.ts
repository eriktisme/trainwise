import type { StrengthHistory } from './inputs'
import type { Exercise, ExerciseSet, Weight } from './plan'

export interface CatalogueExercise {
  readonly name: string
  /** Hevy's built-in exercise template, as `exercise_template_id`. */
  readonly hevyTemplateId: string
  /** Whether it is done with a weight; a plank is not. */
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
} as const satisfies Record<string, CatalogueExercise>

export type ExerciseKey = keyof typeof EXERCISES

/** What a strength Workout Template asks of one exercise. */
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

// Epley's estimate of the most the Athlete could lift once.
const oneRepMax = (kilograms: number, reps: number): number =>
  kilograms * (1 + reps / 30)

/*
 * The weight that leaves the same reps in reserve as the cue would, from the
 * best set the history holds, rounded down to the next plate.
 */
const weightFor = (
  prescription: ExercisePrescription,
  history: StrengthHistory
): Weight => {
  const lifts = history.filter(
    (each) =>
      each.exercise === prescription.exercise &&
      each.kilograms > 0 &&
      each.reps > 0
  )
  const { reps } = prescription.set
  if (reps === null || lifts.length === 0)
    return { kind: 'reps-in-reserve', reps: REPS_IN_RESERVE }
  const best = Math.max(
    ...lifts.map((each) => oneRepMax(each.kilograms, each.reps))
  )
  const kilograms =
    Math.floor(best / (1 + (reps + REPS_IN_RESERVE) / 30) / WEIGHT_STEP_KG) *
    WEIGHT_STEP_KG
  return kilograms > 0
    ? { kind: 'kilograms', kilograms }
    : { kind: 'reps-in-reserve', reps: REPS_IN_RESERVE }
}

/** Each exercise of a strength Workout, with its sets and the weight from the Athlete's history. */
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
