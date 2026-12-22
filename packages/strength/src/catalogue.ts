/** One set of an exercise: a number of reps, or seconds of a hold such as a plank. */
export type ExerciseSet =
  | { readonly reps: number; readonly seconds: null }
  | { readonly reps: null; readonly seconds: number }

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
 * that never changes. Hevy's API spec lists no built-in exercises, and asking
 * for them needs an Athlete's key, so the IDs come from public copies: Hevy's
 * own exercise list in github.com/hevyapp/hevy-gpt, and two exports of
 * GET /v1/exercise_templates, in github.com/johnson4601/AI_Fitness and
 * github.com/SleepyPlaytapus/hevy-custom-routines. Both exports hold every ID.
 * Hevy's own list lacks the split squat, calf raise and inverted row, and the
 * bodyweight ones but the push-up, plank and pike push-up, so the first call
 * with a real key should check those.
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
    // Hevy logs it with a dumbbell; with no weight sent, the Athlete logs body weight.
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
  // For the full-body Templates.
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
  // It needs a bar or a sturdy table at hip height, which most homes have.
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

/** Whether a listed exercise is one a strength session can hold: counted in reps or held for time, and not cardio. */
export const isStrength = (
  listed: Pick<ListedExercise, 'type' | 'primaryMuscleGroup'>
): boolean =>
  kindOf(listed.type) !== null && listed.primaryMuscleGroup !== 'cardio'

/**
 * The catalogue's strength Exercises from closest to furthest from a listed
 * one: of those counted the same way, in reps or held for time, those of the
 * same muscle group first, then of the same part of the body, then lifted
 * with a weight or not alike, then of the same equipment, the catalogue's
 * order breaking a tie. That order is our choice: the muscle group says most
 * about how hard a set is, the weight and equipment what the gym needs. None for a cardio exercise or one counted in
 * distance, which no strength session holds.
 */
export const closestExercises = (listed: ListedExercise): ExerciseKey[] => {
  const kind = kindOf(listed.type)
  if (kind === null || listed.primaryMuscleGroup === 'cardio') return []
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
  const ranked = CATALOGUE.flatMap(([key, each], order) =>
    // A mobility hold has no type, so nothing from Hevy is sized from it.
    each.type === undefined || kindOf(each.type) !== kind
      ? []
      : [{ key, rank: [...rank(each), order] }]
  )
  ranked.sort((a, b) => {
    const at = a.rank.findIndex((value, i) => value !== b.rank[i])
    return at === -1 ? 0 : (a.rank[at] ?? 0) - (b.rank[at] ?? 0)
  })
  return ranked.map(({ key }) => key)
}

/**
 * The catalogue Exercise a listed one is sized from: itself when it is one,
 * else the first of `closestExercises`. Null for one with no sensible match,
 * a cardio exercise or one counted in distance, which is not offered for a
 * strength session.
 */
export const closestExercise = (listed: ListedExercise): ExerciseKey | null =>
  catalogueKeyOf(listed.hevyTemplateId) ?? closestExercises(listed)[0] ?? null

/** A catalogue Exercise as Hevy lists it, so it can be compared with the Athlete's own. */
export const listedOf = (key: ExerciseKey): ListedExercise | null => {
  const each: CatalogueExercise = EXERCISES[key]
  return each.hevyTemplateId === null || each.type === undefined
    ? null
    : {
        hevyTemplateId: each.hevyTemplateId,
        title: each.name,
        type: each.type,
        primaryMuscleGroup: each.muscle ?? 'other',
        equipment: each.equipment ?? 'none',
      }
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
