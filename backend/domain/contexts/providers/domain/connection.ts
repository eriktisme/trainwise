/** The Providers TrainWise can connect to: Intervals.icu for runs and rides, Hevy for strength. */
export const PROVIDERS = ['intervals.icu', 'hevy'] as const

export type Provider = (typeof PROVIDERS)[number]

export const INTERVALS: Provider = 'intervals.icu'

export const HEVY: Provider = 'hevy'

// Fixed on Hevy's OAuth app when it was made, so each Connection holds what the app asks for: read workouts back, keep routines, read the exercise list.
export const HEVY_SCOPE = 'read-workout,modify-routine,read-exercise'

// Reads Activities, wellness and the settings that hold the Thresholds; writes only the calendar, for planned Workouts.
export const INTERVALS_SCOPE =
  'ACTIVITY:READ,WELLNESS:READ,SETTINGS:READ,CALENDAR:WRITE'

/** The Athlete's permission for TrainWise to read their data at a Provider, and send it their Workouts. */
export interface Connection {
  readonly provider: Provider
  /** The Athlete's own ID at the Provider, which its webhooks name. */
  readonly providerAthleteId: string
  /** What the Athlete granted, as the Provider wrote it. */
  readonly scope: string
  readonly connectedAt: Date
  /** When the Provider refused its token or key, or null while it works; a lost Connection is never called again. */
  readonly lostAt: Date | null
}

/** A Connection as it is stored, with its access token sealed. */
export interface StoredConnection extends Connection {
  readonly sealedAccessToken: string
  /** Hevy's single-use refresh token, sealed; null for Intervals.icu, whose token never expires. */
  readonly sealedRefreshToken?: string | null
  /** When the access token stops working; null when it never does. */
  readonly expiresAt?: Date | null
}
