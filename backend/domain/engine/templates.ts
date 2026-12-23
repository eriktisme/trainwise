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

/** Every Workout comes from one of these, each with its coaching basis, whose sources the README lists. */
export const TEMPLATES = {
  // The easy volume of a polarised week (Seiler and Kjerland, 2006).
  'easy-run': steady('easy-run', 'running', 'easy'),
  // Daniels; Pfitzinger and Douglas.
  'long-run': steady('long-run', 'running', 'long'),
  // Pyramidal base work (Kenneally and others, 2018).
  'tempo-run': intervals('tempo-run', 'running', {
    work: 'tempo',
    repeats: [1, 1],
    workMinutes: [20, 35],
    recoveryMinutes: 0,
    workShareCap: 0.1,
  }),
  // Daniels' cruise intervals, at most 10% of the week's running.
  'threshold-run': intervals('threshold-run', 'running', {
    work: 'threshold',
    repeats: [3, 5],
    workMinutes: [6, 8],
    recoveryMinutes: 2,
    workShareCap: 0.1,
  }),
  /*
   * Daniels' interval pace, at most 8% of the week's running. Repeats of a few
   * minutes raised VO2max where threshold running did not (Helgerud and
   * others, 2007, "Aerobic high-intensity intervals improve VO2max more than
   * moderate training"), and those of two minutes or more spend more time near
   * it (Schoenmakers and others, 2026, PMC13480085, a review of single sessions).
   */
  'vo2max-run': intervals('vo2max-run', 'running', {
    work: 'vo2max',
    repeats: [4, 6],
    workMinutes: [3, 3],
    recoveryMinutes: 3,
    workShareCap: 0.08,
  }),
  // Specific endurance in the last weeks (Pfitzinger and Douglas); the 20% cap is our choice.
  'race-pace-run': intervals('race-pace-run', 'running', {
    work: 'tempo',
    repeats: [2, 3],
    workMinutes: [10, 15],
    recoveryMinutes: 2,
    workShareCap: 0.2,
  }),
  // The easy volume of a polarised week.
  'endurance-ride': steady('endurance-ride', 'cycling', 'easy'),
  // Endurance for long events (Coggan and Allen).
  'long-ride': steady('long-ride', 'cycling', 'long'),
  // Base work for time-limited riders (Coggan and Allen).
  'sweet-spot-ride': intervals('sweet-spot-ride', 'cycling', {
    work: 'sweet-spot',
    repeats: [2, 3],
    workMinutes: [12, 20],
    recoveryMinutes: 5,
    workShareCap: null,
  }),
  // Up to PRODUCT.md's own example, 3 x 15 min; Coggan and Allen.
  'threshold-ride': intervals('threshold-ride', 'cycling', {
    work: 'threshold',
    repeats: [2, 3],
    workMinutes: [8, 15],
    recoveryMinutes: 5,
    workShareCap: null,
  }),
  /*
   * Short intervals for shorter events (Stöggl and Sperlich, 2014). In 35
   * recreational cyclists 4 x 8 minutes gained more than 4 x 4 (Seiler and
   * others, 2013, "Adaptations to aerobic interval training"), and in 63 trained
   * ones the order of 16, 8 and 4 minutes made no difference (Sylta and others,
   * 2016, "The effect of different high-intensity periodization models on
   * endurance adaptations"), so Build may take turns with threshold.
   */
  'vo2max-ride': intervals('vo2max-ride', 'cycling', {
    work: 'vo2max',
    repeats: [4, 5],
    workMinutes: [4, 4],
    recoveryMinutes: 4,
    workShareCap: null,
  }),
  // Friel's 30-minute time trial, whose last 20 minutes give the threshold, so its work is three 10-minute parts to tell them apart.
  'threshold-test-run': intervals('threshold-test-run', 'running', {
    work: 'threshold',
    repeats: [3, 3],
    workMinutes: [10, 10],
    recoveryMinutes: 0,
    workShareCap: null,
  }),
  // Coggan and Allen's 20-minute test: 95% of its average power is the threshold.
  'threshold-test-ride': intervals('threshold-test-ride', 'cycling', {
    work: 'threshold',
    repeats: [1, 1],
    workMinutes: [20, 20],
    recoveryMinutes: 0,
    workShareCap: null,
  }),
  'strength-endurance': strength('strength-endurance'),
  'strength-power': strength('strength-power'),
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
  // Static holds for the hips and legs running and cycling tighten: our choice.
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
