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

// A Synthetic Athlete's come measured already, since no Provider holds anything to measure them from.
export type NewActivity = Omit<Activity, 'athleteId'> &
  Partial<ActivityMeasures> & {
    /** The day it started on where the Athlete was, which a Workout's date is in; absent when unknown. */
    readonly startedOn?: string | null
    /** Its parts in order, when the Provider sent them; absent or null when it did not. */
    readonly intervals?: readonly ActivityInterval[] | null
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
  // The Athlete's own day it started on, which a Provider's lists are asked by.
  readonly day: string
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  // Measured before TrainWise kept time in zones, so only those are asked for, never its streams again.
  readonly onlyZones: boolean
}

/** What measuring found for one Activity, under its Provider's ID; a field left out stays as it was. */
export interface MeasuredActivity extends Partial<ActivityMeasures> {
  readonly providerActivityId: string
  readonly timeInZones?: TimeInZones
  readonly elevationGainMeters?: number | null
  readonly deviceName?: string | null
}
