import type { ZoneTime } from '@repo/contracts'

export const SPORTS = ['running', 'cycling', 'strength', 'mobility'] as const

export type Sport = (typeof SPORTS)[number]

// A measure the device did not record is null, not zero, so averages never count it.
export interface Activity {
  readonly id: string
  readonly athleteId: string
  readonly sport: Sport
  readonly name: string
  readonly startedAt: Date
  // Moving time.
  readonly durationSeconds: number
  readonly distanceMeters: number | null
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  readonly trainingLoad: number
  // How far it climbed; absent where the code that made it knew nothing of climbing.
  readonly elevationGainMeters?: number | null
  // The device that recorded it, as the Provider names it.
  readonly deviceName?: string | null
  // Whether the Provider marks it a race; absent or null when it does not say.
  readonly race?: boolean | null
  // Absent or null until TrainWise has asked the Provider.
  readonly timeInZones?: TimeInZones | null
}

/** What an Activity's Zones were measured by. */
export type ZoneMeasure = 'heart-rate' | 'pace' | 'power'

/** A run's or ride's time in each of the Athlete's Zones, lowest first, each with whether it counts as easy, steady or hard. */
export interface TimeInZones {
  /** Null, with no Zones, when the device recorded none of them, or it is neither a run nor a ride. */
  readonly by: ZoneMeasure | null
  readonly zones: readonly ZoneTime[]
}

/** The pace held in one band of heart rate, 5 beats per minute wide, around `bpm`. */
export interface HeartRatePace {
  readonly bpm: number
  readonly seconds: number
  readonly metersPerSecond: number
}

/** What TrainWise works out from an Activity's recordings after storing it, which a list of Activities never carries. */
export interface ActivityMeasures {
  readonly best20MinutePower: number | null
  readonly paceByHeartRate: readonly HeartRatePace[] | null
  /** How far heart rate drifted over its second half for the same pace or power, as a share; null for one too short, without heart rate, or not measured, and absent where it is not read, as on the phone. */
  readonly heartRateDrift?: number | null
}

/** The distances a run's Best Efforts are kept for, in metres: 400 m, 1 km, 5 km, 10 km, the half and the marathon. */
export const BEST_EFFORT_METERS = [400, 1000, 5000, 10_000, 21_097.5, 42_195]

/** The durations a ride's power curve is kept for, in seconds: 5 seconds, 1, 5 and 20 minutes, and an hour. */
export const POWER_CURVE_SECONDS = [5, 60, 300, 1200, 3600]

/** The fastest an Activity covered one distance, anywhere inside it. */
export interface BestEffort {
  readonly meters: number
  readonly seconds: number
}

/** The most power an Activity held for one duration. */
export interface PowerCurvePoint {
  readonly seconds: number
  readonly watts: number
}

/** An Activity's Best Efforts, shortest first, each only for a distance or duration it covered; its own Sport's list is empty when measured with none, and null until measured. */
export interface ActivityBests {
  readonly bestEfforts: readonly BestEffort[] | null
  readonly powerCurve: readonly PowerCurvePoint[] | null
}

/** One part of an Activity the Provider told apart, such as one repeat of a set of intervals. */
export interface ActivityInterval {
  readonly kind: 'work' | 'recovery'
  // Moving time.
  readonly seconds: number
  readonly distanceMeters: number | null
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  readonly trainingLoad: number | null
}

/** What a set done counted as: a warm-up, a working set, one taken to failure, or a drop set. */
export type ActivitySetKind = 'warm-up' | 'working' | 'failure' | 'drop'

/** One set of an Exercise as the Athlete did it; a measure the Provider did not record is null. */
export interface ActivitySet {
  readonly kind: ActivitySetKind
  readonly reps: number | null
  readonly kilograms: number | null
  readonly seconds: number | null
  readonly meters: number | null
}

/** One Exercise of a strength Activity, in the order the Athlete did them, with its sets. */
export interface ActivityExercise {
  /** Its title at the Provider, such as "Squat (Barbell)". */
  readonly name: string
  /** The Hevy exercise template it was, as a planned Exercise names it; null when the Provider did not say. */
  readonly hevyTemplateId: string | null
  readonly sets: readonly ActivitySet[]
}

// A Synthetic Athlete's come measured already, since no Provider holds anything to measure them from.
export type NewActivity = Omit<Activity, 'athleteId'> &
  Partial<ActivityMeasures> &
  Partial<ActivityBests> & {
    /** The day it started on where the Athlete was, which a Workout's date is in; absent when unknown. */
    readonly startedOn?: string | null
    /** Its parts in order, when the Provider sent them; absent or null when it did not. */
    readonly intervals?: readonly ActivityInterval[] | null
    /** A strength session's Exercises in order, when the Provider sent them; absent or null when it did not. */
    readonly exercises?: readonly ActivityExercise[] | null
  }

/** Which Provider, and which account there, sent an Activity. */
export interface ActivitySource {
  readonly provider: string
  /** The Provider's own ID for the account, such as an Intervals.icu athlete. */
  readonly account: string
}

/** An Activity as a Provider sent it, stored once under the Provider's own ID for it. */
export type ProviderActivity = Omit<NewActivity, 'id'> & {
  readonly providerActivityId: string
}

/** An Activity from a Provider still to be measured, with what decides which requests measuring it takes. */
export interface ActivityToMeasure {
  readonly providerActivityId: string
  readonly sport: Sport
  readonly startedAt: Date
  readonly durationSeconds: number
  // The Athlete's own day it started on, which a Provider's lists are asked by.
  readonly day: string
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  // Measured before TrainWise kept time in zones, so only those are asked for, never its streams again.
  readonly onlyZones: boolean
  // Whether it keeps Best Efforts from before, and how many times its pace curves failed while it had none.
  readonly hasBestEfforts: boolean
  readonly paceTries: number
}

/** What measuring found for one Activity, under its Provider's ID; a field left out stays as it was. */
export interface MeasuredActivity
  extends Partial<ActivityMeasures>, Partial<ActivityBests> {
  readonly providerActivityId: string
  readonly timeInZones?: TimeInZones
  readonly elevationGainMeters?: number | null
  readonly deviceName?: string | null
  /** Its pace curves failed while it had no Best Efforts, so it waits to be measured again, one try more. */
  readonly paceFailed?: true
}
