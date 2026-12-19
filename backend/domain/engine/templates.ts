import type { ExerciseKey, ExercisePrescription } from './exercises'
import type { PlannedSport } from './inputs'
import type { Intensity } from './intensity'

export type WorkoutKind = 'easy' | 'long' | 'hard' | 'strength' | 'mobility'

export interface IntervalShape {
  readonly kind: 'intervals'
  readonly warmUpMinutes: number
  readonly coolDownMinutes: number
  readonly work: Intensity
  /** Fewest and most repeats, from a phase's first week to its last. */
  readonly repeats: readonly [number, number]
  readonly workMinutes: readonly [number, number]
  readonly recoveryMinutes: number
  /** The most of a Week's minutes in this Sport the work may take, or null for no limit. */
  readonly workShareCap: number | null
}

export interface SteadyShape {
  readonly kind: 'steady'
  readonly intensity: Intensity
}

export interface StrengthShape {
  readonly kind: 'strength'
  readonly minutes: number
  readonly exercises: readonly ExercisePrescription[]
}

export interface MobilityShape {
  readonly kind: 'mobility'
  readonly minutes: number
  readonly exercises: readonly ExercisePrescription[]
}

export interface WorkoutTemplate {
  readonly name: string
  readonly sport: PlannedSport
  readonly kind: WorkoutKind
  readonly shape: IntervalShape | SteadyShape | StrengthShape | MobilityShape
}

const steady = (
  name: string,
  sport: PlannedSport,
  kind: 'easy' | 'long'
): WorkoutTemplate => ({
  name,
  sport,
  kind,
  shape: { kind: 'steady', intensity: 'endurance' },
})

const intervals = (
  name: string,
  sport: PlannedSport,
  shape: Omit<IntervalShape, 'kind' | 'warmUpMinutes' | 'coolDownMinutes'>
): WorkoutTemplate => ({
  name,
  sport,
  kind: 'hard',
  shape: {
    kind: 'intervals',
    warmUpMinutes: 15,
    coolDownMinutes: 10,
    ...shape,
  },
})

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

/** Every Workout comes from one of these; the README gives the coaching basis of each. */
export const TEMPLATES = {
  'easy-run': steady('easy-run', 'running', 'easy'),
  'long-run': steady('long-run', 'running', 'long'),
  'tempo-run': intervals('tempo-run', 'running', {
    work: 'tempo',
    repeats: [1, 1],
    workMinutes: [20, 35],
    recoveryMinutes: 0,
    workShareCap: 0.1,
  }),
  'threshold-run': intervals('threshold-run', 'running', {
    work: 'threshold',
    repeats: [3, 5],
    workMinutes: [6, 8],
    recoveryMinutes: 2,
    workShareCap: 0.1,
  }),
  'vo2max-run': intervals('vo2max-run', 'running', {
    work: 'vo2max',
    repeats: [4, 6],
    workMinutes: [3, 3],
    recoveryMinutes: 3,
    workShareCap: 0.08,
  }),
  'race-pace-run': intervals('race-pace-run', 'running', {
    work: 'tempo',
    repeats: [2, 3],
    workMinutes: [10, 15],
    recoveryMinutes: 2,
    workShareCap: 0.2,
  }),
  'endurance-ride': steady('endurance-ride', 'cycling', 'easy'),
  'long-ride': steady('long-ride', 'cycling', 'long'),
  'sweet-spot-ride': intervals('sweet-spot-ride', 'cycling', {
    work: 'sweet-spot',
    repeats: [2, 3],
    workMinutes: [12, 20],
    recoveryMinutes: 5,
    workShareCap: null,
  }),
  'threshold-ride': intervals('threshold-ride', 'cycling', {
    work: 'threshold',
    repeats: [2, 3],
    workMinutes: [8, 15],
    recoveryMinutes: 5,
    workShareCap: null,
  }),
  'vo2max-ride': intervals('vo2max-ride', 'cycling', {
    work: 'vo2max',
    repeats: [4, 5],
    workMinutes: [4, 4],
    recoveryMinutes: 4,
    workShareCap: null,
  }),
  // The run's work is three 10-minute parts so its last 20 minutes are told apart.
  'threshold-test-run': intervals('threshold-test-run', 'running', {
    work: 'threshold',
    repeats: [3, 3],
    workMinutes: [10, 10],
    recoveryMinutes: 0,
    workShareCap: null,
  }),
  'threshold-test-ride': intervals('threshold-test-ride', 'cycling', {
    work: 'threshold',
    repeats: [1, 1],
    workMinutes: [20, 20],
    recoveryMinutes: 0,
    workShareCap: null,
  }),
  'strength-endurance': {
    name: 'strength-endurance',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
      minutes: 45,
      exercises: [
        reps('back-squat', 3, 6, 180),
        reps('romanian-deadlift', 3, 6, 180),
        reps('split-squat', 3, 8, 90, true),
        reps('calf-raise', 3, 12, 60),
        hold('plank', 3, 40, 60),
      ],
    },
  },
  'strength-maintenance': {
    name: 'strength-maintenance',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
      minutes: 30,
      exercises: [
        reps('back-squat', 2, 5, 180),
        reps('romanian-deadlift', 2, 5, 180),
        reps('calf-raise', 2, 12, 60),
        hold('plank', 2, 40, 60),
      ],
    },
  },
  'bodyweight-strength': {
    name: 'bodyweight-strength',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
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
  },
  'bodyweight-power': {
    name: 'bodyweight-power',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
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
  },
  'bodyweight-maintenance': {
    name: 'bodyweight-maintenance',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
      minutes: 30,
      exercises: [
        reps('bulgarian-split-squat', 2, 10, 90, true),
        reps('single-leg-glute-bridge', 2, 12, 60, true),
        reps('single-leg-calf-raise', 2, 15, 60, true),
        hold('plank', 2, 40, 60),
      ],
    },
  },
  // The full-body Templates keep each lower-body one's minutes, trading leg accessories for a push, a pull and a press.
  'full-body-endurance': {
    name: 'full-body-endurance',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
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
  },
  'full-body-maintenance': {
    name: 'full-body-maintenance',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
      minutes: 30,
      exercises: [
        reps('back-squat', 2, 5, 180),
        reps('romanian-deadlift', 2, 5, 180),
        reps('dumbbell-bench-press', 2, 6, 90),
        reps('dumbbell-row', 2, 6, 90, true),
      ],
    },
  },
  'bodyweight-full-body': {
    name: 'bodyweight-full-body',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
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
  },
  'bodyweight-full-body-power': {
    name: 'bodyweight-full-body-power',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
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
  },
  'bodyweight-full-body-maintenance': {
    name: 'bodyweight-full-body-maintenance',
    sport: 'strength',
    kind: 'strength',
    shape: {
      kind: 'strength',
      minutes: 30,
      exercises: [
        reps('bulgarian-split-squat', 2, 10, 90, true),
        reps('push-up', 2, 10, 90),
        reps('inverted-row', 2, 8, 90),
        hold('plank', 2, 40, 60),
      ],
    },
  },
  mobility: {
    name: 'mobility',
    sport: 'mobility',
    kind: 'mobility',
    shape: {
      kind: 'mobility',
      minutes: 20,
      exercises: [
        hold('hip-flexor-stretch', 2, 40, 10, true),
        hold('hamstring-stretch', 2, 40, 10, true),
        hold('pigeon-stretch', 2, 40, 10, true),
        hold('quad-stretch', 2, 40, 10, true),
        hold('calf-stretch', 2, 40, 10, true),
        hold('childs-pose', 2, 60, 10),
      ],
    },
  },
  'mobility-short': {
    name: 'mobility-short',
    sport: 'mobility',
    kind: 'mobility',
    shape: {
      kind: 'mobility',
      minutes: 15,
      exercises: [
        hold('hip-flexor-stretch', 2, 40, 10, true),
        hold('hamstring-stretch', 2, 40, 10, true),
        hold('pigeon-stretch', 2, 40, 10, true),
        hold('calf-stretch', 2, 40, 10, true),
        hold('childs-pose', 2, 60, 10),
      ],
    },
  },
} as const satisfies Record<string, WorkoutTemplate>

export type TemplateName = keyof typeof TEMPLATES
