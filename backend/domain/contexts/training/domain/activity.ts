export const SPORTS = ['running', 'cycling', 'strength', 'mobility'] as const

/** The kind of training an Activity is. */
export type Sport = (typeof SPORTS)[number]

/**
 * A session the Athlete actually did, as a device recorded it. Measures a
 * device may not record, such as the distance of a strength session, are
 * absent rather than zero.
 */
export interface Activity {
  /** A UUIDv7 whose time is when the Activity started. */
  readonly id: string
  readonly athleteId: string
  readonly sport: Sport
  readonly name: string
  readonly startedAt: Date
  /** Moving time, in whole seconds. */
  readonly durationSeconds: number
  readonly distanceMeters: number | null
  /** In beats per minute. */
  readonly averageHeartRate: number | null
  /** In watts. */
  readonly averagePower: number | null
  readonly trainingLoad: number
}

/** An Activity to record for the Athlete a transaction is bound to. */
export type NewActivity = Omit<Activity, 'athleteId'>
