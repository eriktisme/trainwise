import type { StrengthHistory } from './inputs'
import type { Exercise, ExerciseSet, StrengthWorkout, Weight } from './plan'

export interface CatalogueExercise {
  readonly name: string
  /** Hevy's built-in exercise template, as `exercise_template_id`; null for a mobility Exercise, which is never sent to Hevy. */
  readonly hevyTemplateId: string | null
  /** Whether it is done with a weight, which takes a gym; a plank and every bodyweight exercise are not. */
  readonly weighted: boolean
  /** Hevy's `primary_muscle_group`, `equipment` and `type` for it, which the closest match compares; absent for a mobility Exercise. */
  readonly muscle?: string
  readonly equipment?: string
  readonly type?: string
}

/*
 * The exercises the strength Workout Templates use, keyed by a TrainWise key
 * that never changes. Hevy's IDs come from its own exercise list in
 * github.com/hevyapp/hevy-gpt, and two exports of GET /v1/exercise_templates,
 * in github.com/johnson4601/AI_Fitness and
 * github.com/SleepyPlaytapus/hevy-custom-routines; the README says which.
 * Each one's muscle, equipment and type are as the first export gives them.
 */
export const EXERCISES = {
  'back-squat': {
    name: 'Back squat',
    hevyTemplateId: 'D04AC939',
    weighted: true,
    muscle: 'quadriceps',
    equipment: 'barbell',
    type: 'weight_reps',
  },
  'romanian-deadlift': {
    name: 'Romanian deadlift',
    hevyTemplateId: '2B4B7310',
    weighted: true,
    muscle: 'hamstrings',
    equipment: 'barbell',
    type: 'weight_reps',
  },
  'split-squat': {
    name: 'Split squat',
    hevyTemplateId: '20C1A3CB',
    weighted: true,
    muscle: 'quadriceps',
    equipment: 'dumbbell',
    type: 'weight_reps',
  },
  'calf-raise': {
    name: 'Calf raise',
    hevyTemplateId: '6DA40660',
    weighted: true,
    muscle: 'calves',
    equipment: 'dumbbell',
    type: 'weight_reps',
  },
  plank: {
    name: 'Plank',
    hevyTemplateId: 'C6C9B8A0',
    weighted: false,
    muscle: 'abdominals',
    equipment: 'none',
    type: 'duration',
  },
  'bulgarian-split-squat': {
    name: 'Bulgarian split squat',
    hevyTemplateId: 'B5D3A742',
    weighted: false,
    muscle: 'quadriceps',
    equipment: 'dumbbell',
    type: 'weight_reps',
  },
  'single-leg-glute-bridge': {
    name: 'Single-leg glute bridge',
    hevyTemplateId: 'CBC0D834',
    weighted: false,
    muscle: 'glutes',
    equipment: 'none',
    type: 'reps_only',
  },
  'single-leg-hip-thrust': {
    name: 'Single-leg hip thrust',
    hevyTemplateId: '487B3755',
    weighted: false,
    muscle: 'glutes',
    equipment: 'none',
    type: 'reps_only',
  },
  'jump-squat': {
    name: 'Jump squat',
    hevyTemplateId: '70D4EBBF',
    weighted: false,
    muscle: 'quadriceps',
    equipment: 'none',
    type: 'reps_only',
  },
  'push-up': {
    name: 'Push-up',
    hevyTemplateId: '392887AA',
    weighted: false,
    muscle: 'chest',
    equipment: 'none',
    type: 'reps_only',
  },
  'single-leg-calf-raise': {
    name: 'Single-leg calf raise',
    hevyTemplateId: '238BA231',
    weighted: false,
    muscle: 'calves',
    equipment: 'none',
    type: 'reps_only',
  },
  'side-plank': {
    name: 'Side plank',
    hevyTemplateId: 'E3EDA509',
    weighted: false,
    muscle: 'abdominals',
    equipment: 'none',
    type: 'duration',
  },
  // For the full-body Templates; each ID is in hevy-gpt's list and both exports, except Inverted Row, which is in the two exports only.
  'dumbbell-bench-press': {
    name: 'Dumbbell bench press',
    hevyTemplateId: '3601968B',
    weighted: true,
    muscle: 'chest',
    equipment: 'dumbbell',
    type: 'weight_reps',
  },
  'dumbbell-row': {
    name: 'Dumbbell row',
    hevyTemplateId: 'F1E57334',
    weighted: true,
    muscle: 'lats',
    equipment: 'dumbbell',
    type: 'weight_reps',
  },
  'dumbbell-overhead-press': {
    name: 'Dumbbell overhead press',
    hevyTemplateId: '6AC96645',
    weighted: true,
    muscle: 'shoulders',
    equipment: 'dumbbell',
    type: 'weight_reps',
  },
  'inverted-row': {
    name: 'Inverted row',
    hevyTemplateId: '425805F4',
    weighted: false,
    muscle: 'upper_back',
    equipment: 'machine',
    type: 'reps_only',
  },
  'pike-push-up': {
    name: 'Pike push-up',
    hevyTemplateId: '0EFE8162',
    weighted: false,
    muscle: 'shoulders',
    equipment: 'none',
    type: 'reps_only',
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

/** One exercise of the Athlete's Exercise List, in Hevy's own words, as `GET /v1/exercise_templates` gives it. */
export interface ListedExercise {
  readonly hevyTemplateId: string
  readonly title: string
  /** Hevy's exercise type, such as `weight_reps`, `reps_only` or `duration`. */
  readonly type: string
  readonly primaryMuscleGroup: string
  readonly equipment: string
}

// Hevy's types counted in reps, and those held for time; the rest, such as `distance_duration`, are no strength exercise.
const REPS_TYPES = new Set([
  'weight_reps',
  'reps_only',
  'bodyweight_reps',
  'bodyweight_weighted',
  'bodyweight_assisted_reps',
  'bodyweight_assisted',
])
const HOLD_TYPES = new Set(['duration', 'weight_duration'])

/** Whether a listed exercise is lifted with a weight, which takes a gym. */
export const takesWeight = ({ type }: Pick<ListedExercise, 'type'>): boolean =>
  type === 'weight_reps' || type === 'weight_duration'

const kindOf = (type: string): 'reps' | 'hold' | null =>
  REPS_TYPES.has(type) ? 'reps' : HOLD_TYPES.has(type) ? 'hold' : null

// Our grouping of Hevy's muscle groups by what a session trains; `full_body`, `neck` and `other` belong to none.
const REGIONS: Readonly<Record<string, string>> = {
  quadriceps: 'legs',
  hamstrings: 'legs',
  glutes: 'legs',
  calves: 'legs',
  abductors: 'legs',
  adductors: 'legs',
  chest: 'push',
  shoulders: 'push',
  triceps: 'push',
  lats: 'pull',
  upper_back: 'pull',
  traps: 'pull',
  biceps: 'pull',
  forearms: 'pull',
  abdominals: 'core',
  lower_back: 'core',
}

const CATALOGUE = Object.entries(EXERCISES) as [
  ExerciseKey,
  CatalogueExercise,
][]

/** The catalogue Exercise that is this Hevy exercise itself, by its Hevy ID. */
export const catalogueKeyOf = (hevyTemplateId: string): ExerciseKey | null =>
  CATALOGUE.find(([, each]) => each.hevyTemplateId === hevyTemplateId)?.[0] ??
  null

/**
 * The catalogue Exercise a listed one is sized from: itself when it is one;
 * else, of those counted the same way, in reps or held for time, the one of
 * the same muscle group, then of the same part of the body, then lifted with
 * a weight or not alike, then of the same equipment, the catalogue's order
 * breaking a tie. Null for one with no sensible match, a cardio exercise or
 * one counted in distance, which is not offered for a strength session.
 */
export const closestExercise = (listed: ListedExercise): ExerciseKey | null => {
  const itself = catalogueKeyOf(listed.hevyTemplateId)
  if (itself !== null) return itself
  const kind = kindOf(listed.type)
  if (kind === null || listed.primaryMuscleGroup === 'cardio') return null
  const region = REGIONS[listed.primaryMuscleGroup]
  const weighted = takesWeight(listed)
  const rank = (each: CatalogueExercise): number[] => [
    each.muscle === listed.primaryMuscleGroup
      ? 0
      : region !== undefined && REGIONS[each.muscle ?? ''] === region
        ? 1
        : 2,
    each.weighted === weighted ? 0 : 1,
    each.equipment === listed.equipment ? 0 : 1,
  ]
  const better = (a: number[], b: number[]): boolean => {
    const at = a.findIndex((value, i) => value !== b[i])
    return at !== -1 && (a[at] ?? 0) < (b[at] ?? 0)
  }
  let best: [ExerciseKey, number[]] | null = null
  for (const [key, each] of CATALOGUE) {
    // A mobility hold has no type, so nothing from Hevy is sized from it.
    if (each.type === undefined || kindOf(each.type) !== kind) continue
    const ranked = rank(each)
    if (best === null || better(ranked, best[1])) best = [key, ranked]
  }
  return best?.[0] ?? null
}

/** The key a planned Exercise from the Exercise List goes by, unless it is a catalogue one. */
export const listedKeyOf = (hevyTemplateId: string): string =>
  catalogueKeyOf(hevyTemplateId) ?? `hevy:${hevyTemplateId}`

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
