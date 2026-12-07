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

export type NewActivity = Omit<Activity, 'athleteId'>

/** An Activity as a Provider sent it, stored once under the Provider's own ID for it. */
export type ProviderActivity = Omit<NewActivity, 'id'> & {
  readonly providerActivityId: string
}
