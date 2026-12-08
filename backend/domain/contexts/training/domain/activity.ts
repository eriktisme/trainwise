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

export type NewActivity = Omit<Activity, 'athleteId'> & {
  /** The day it started on where the Athlete was, which a Workout's date is in; absent when unknown. */
  readonly startedOn?: string | null
  /** Its parts in order, when the Provider sent them; absent or null when it did not. */
  readonly intervals?: readonly ActivityInterval[] | null
}

/** An Activity as a Provider sent it, stored once under the Provider's own ID for it. */
export type ProviderActivity = Omit<NewActivity, 'id'> & {
  readonly providerActivityId: string
}
