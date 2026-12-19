import { STRENGTH_SESSIONS, type StrengthTemplateName } from '@repo/strength'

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

// The strength templates' Exercises are shared with the phone, which sizes a swap the same way.
const strength = (
  name: StrengthTemplateName
): WorkoutTemplate & { readonly shape: StrengthShape } => ({
  name,
  sport: 'strength',
  kind: 'strength',
  shape: { kind: 'strength', ...STRENGTH_SESSIONS[name] },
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
  'strength-endurance': strength('strength-endurance'),
  'strength-maintenance': strength('strength-maintenance'),
  'bodyweight-strength': strength('bodyweight-strength'),
  'bodyweight-power': strength('bodyweight-power'),
  'bodyweight-maintenance': strength('bodyweight-maintenance'),
  'full-body-endurance': strength('full-body-endurance'),
  'full-body-maintenance': strength('full-body-maintenance'),
  'bodyweight-full-body': strength('bodyweight-full-body'),
  'bodyweight-full-body-power': strength('bodyweight-full-body-power'),
  'bodyweight-full-body-maintenance': strength(
    'bodyweight-full-body-maintenance'
  ),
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
