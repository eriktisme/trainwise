import {
  EXERCISES,
  type ExerciseKey,
  type ExercisePrescription,
} from './catalogue'

/** The minutes and Exercises of one strength Workout Template. */
export interface StrengthSession {
  readonly minutes: number
  readonly exercises: readonly ExercisePrescription[]
}

const reps = (
  exercise: ExerciseKey,
  sets: number,
  each: number,
  restSeconds: number,
  eachSide = false
): ExercisePrescription => ({
  exercise,
  sets,
  set: { reps: each, seconds: null },
  eachSide,
  restSeconds,
})

const hold = (
  exercise: ExerciseKey,
  sets: number,
  seconds: number,
  restSeconds: number,
  eachSide = false
): ExercisePrescription => ({
  exercise,
  sets,
  set: { reps: null, seconds },
  eachSide,
  restSeconds,
})

/**
 * What each strength Workout Template holds, by its name in the Training
 * Engine, which builds those templates from these. Heavy squats and deadlifts
 * help running and cycling economy, and fewer sets keep strength through Peak
 * and Taper (Rønnestad and Mujika, 2014). Without a gym, light loads lifted
 * close to failure build about as much muscle, though less maximal strength
 * (Schoenfeld and others, 2017), so leg work goes one leg at a time, which by
 * our reasoning about doubles each leg's load, at reps high enough to come
 * near failure; Build adds jumps, since plyometrics improved running economy
 * (Spurrs and others, 2003; Saunders and others, 2006). The exact sets, reps
 * and rests are our choice: a rest under or over a minute made no difference
 * to strength (Currier and others, 2026), so three minutes is for comfort.
 */
export const STRENGTH_SESSIONS = {
  'strength-endurance': {
    minutes: 45,
    exercises: [
      reps('back-squat', 3, 6, 180),
      reps('romanian-deadlift', 3, 6, 180),
      reps('split-squat', 3, 8, 90, true),
      reps('calf-raise', 3, 12, 60),
      hold('plank', 3, 40, 60),
    ],
  },
  // For a runner in Build: jumps beside heavy lifts helped running economy most, on low certainty (Blagrove and others, 2018; Llanos-Lagos and others, 2024), and 24 jumps is the most for power (Currier and others, 2026).
  'strength-power': {
    minutes: 45,
    exercises: [
      reps('back-squat', 3, 6, 180),
      reps('romanian-deadlift', 3, 6, 180),
      reps('jump-squat', 3, 8, 90),
      reps('calf-raise', 3, 12, 60),
      hold('plank', 3, 40, 60),
    ],
  },
  'strength-maintenance': {
    minutes: 30,
    exercises: [
      reps('back-squat', 2, 5, 180),
      reps('romanian-deadlift', 2, 5, 180),
      reps('calf-raise', 2, 12, 60),
      hold('plank', 2, 40, 60),
    ],
  },
  'bodyweight-strength': {
    minutes: 45,
    exercises: [
      reps('bulgarian-split-squat', 3, 10, 90, true),
      reps('single-leg-glute-bridge', 3, 12, 60, true),
      reps('push-up', 3, 10, 90),
      reps('single-leg-calf-raise', 3, 15, 60, true),
      hold('plank', 3, 40, 60),
      hold('side-plank', 2, 30, 60, true),
    ],
  },
  'bodyweight-power': {
    minutes: 45,
    exercises: [
      reps('bulgarian-split-squat', 3, 12, 90, true),
      reps('jump-squat', 3, 8, 90),
      reps('single-leg-hip-thrust', 3, 12, 60, true),
      reps('push-up', 3, 12, 90),
      reps('single-leg-calf-raise', 3, 20, 60, true),
      hold('side-plank', 2, 40, 60, true),
    ],
  },
  'bodyweight-maintenance': {
    minutes: 30,
    exercises: [
      reps('bulgarian-split-squat', 2, 10, 90, true),
      reps('single-leg-glute-bridge', 2, 12, 60, true),
      reps('single-leg-calf-raise', 2, 15, 60, true),
      hold('plank', 2, 40, 60),
    ],
  },
  // The full-body Templates keep each lower-body one's minutes, trading leg accessories for a push, a pull and a press: our choice, one movement each way in the time an accessory took.
  'full-body-endurance': {
    minutes: 45,
    exercises: [
      reps('back-squat', 3, 6, 180),
      reps('romanian-deadlift', 3, 6, 180),
      reps('dumbbell-bench-press', 3, 8, 90),
      reps('dumbbell-row', 3, 8, 90, true),
      reps('dumbbell-overhead-press', 2, 8, 90),
      hold('plank', 2, 40, 60),
    ],
  },
  'full-body-maintenance': {
    minutes: 30,
    exercises: [
      reps('back-squat', 2, 5, 180),
      reps('romanian-deadlift', 2, 5, 180),
      reps('dumbbell-bench-press', 2, 6, 90),
      reps('dumbbell-row', 2, 6, 90, true),
    ],
  },
  'bodyweight-full-body': {
    minutes: 45,
    exercises: [
      reps('bulgarian-split-squat', 3, 10, 90, true),
      reps('single-leg-glute-bridge', 3, 12, 60, true),
      reps('push-up', 3, 10, 90),
      reps('inverted-row', 3, 8, 90),
      reps('pike-push-up', 2, 8, 90),
      hold('plank', 2, 40, 60),
    ],
  },
  'bodyweight-full-body-power': {
    minutes: 45,
    exercises: [
      reps('bulgarian-split-squat', 3, 12, 90, true),
      reps('jump-squat', 3, 8, 90),
      reps('push-up', 3, 12, 90),
      reps('inverted-row', 3, 10, 90),
      reps('pike-push-up', 3, 10, 90),
      hold('side-plank', 2, 40, 60, true),
    ],
  },
  'bodyweight-full-body-maintenance': {
    minutes: 30,
    exercises: [
      reps('bulgarian-split-squat', 2, 10, 90, true),
      reps('push-up', 2, 10, 90),
      reps('inverted-row', 2, 8, 90),
      hold('plank', 2, 40, 60),
    ],
  },
} as const satisfies Record<string, StrengthSession>

export type StrengthTemplateName = keyof typeof STRENGTH_SESSIONS

const PRESCRIBED: readonly {
  readonly prescription: ExercisePrescription
  readonly minutes: number
}[] = Object.values(STRENGTH_SESSIONS).flatMap(
  ({ minutes, exercises }: StrengthSession) =>
    exercises.map((prescription) => ({ prescription, minutes }))
)

/** The catalogue's strength Exercises, which a strength Workout may hold; mobility's holds are not among them. */
export const STRENGTH_EXERCISES: readonly ExerciseKey[] = (
  Object.keys(EXERCISES) as ExerciseKey[]
).filter((key) =>
  PRESCRIBED.some(({ prescription }) => prescription.exercise === key)
)

export const isStrengthKey = (key: string): key is ExerciseKey =>
  (STRENGTH_EXERCISES as readonly string[]).includes(key)

/** How a template of a Workout's own minutes prescribes an Exercise, or else the first that holds it; every strength Exercise is in one. */
export const prescriptionOf = (
  exercise: ExerciseKey,
  minutes: number
): ExercisePrescription => {
  const holding = PRESCRIBED.filter(
    ({ prescription }) => prescription.exercise === exercise
  )
  const chosen = holding.find((each) => each.minutes === minutes) ?? holding[0]
  if (chosen === undefined) throw new Error(`No template holds ${exercise}`)
  return chosen.prescription
}
