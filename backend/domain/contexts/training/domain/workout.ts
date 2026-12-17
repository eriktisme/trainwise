import type { Sport } from './activity'

/** A band of intensity, `low` to `high`; for pace, seconds per kilometre, so `low` is the faster end. */
export interface Band {
  readonly low: number
  readonly high: number
}

/** One step of a planned Workout, in the order the Athlete does them, with each repeat a step of its own. */
export interface PlannedStep {
  readonly kind: 'warm-up' | 'work' | 'recovery' | 'cool-down' | 'steady'
  readonly seconds: number
  readonly pace: Band | null
  readonly power: Band | null
  readonly heartRate: Band | null
  readonly trainingLoad: number
}

/**
 * A Workout as matching reads it, which the planning context maps its
 * Season Plan onto, so this context never reads planning's records.
 */
export interface PlannedWorkout {
  readonly id: string
  readonly date: string
  /** The day the Athlete moved it off, through a Workout Option, or null; an Activity there may still be it, done before the move reached TrainWise. */
  readonly movedFrom: string | null
  /** The Workout swapped onto `movedFrom` in its place for Readiness, or null; an Activity there is whichever of the two it is closer to, and the other is then not missed. */
  readonly swappedWith: string | null
  readonly sport: Sport
  /** Null for a Goal Event, which the Athlete races rather than follows. */
  readonly seconds: number | null
  readonly trainingLoad: number | null
  /** How hard it is meant to feel, on the 1 to 10 scale the Athlete rates effort on; null for strength and a Goal Event. */
  readonly effort: number | null
  readonly steps: readonly PlannedStep[]
}

/** A day an approved Season Plan covers, and the Workouts planned on it; a rest day has none. */
export interface PlannedDay {
  readonly date: string
  readonly workouts: readonly PlannedWorkout[]
}

/** The days an approved Season Plan covers from `from` to `until`, both included; a day no plan covers is left out. */
export type WorkoutsPlanned = (
  from: string,
  until: string
) => Promise<readonly PlannedDay[]>
