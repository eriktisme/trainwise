/** The Providers TrainWise can connect to; Intervals.icu is the first. */
export const PROVIDERS = ['intervals.icu'] as const

export type Provider = (typeof PROVIDERS)[number]

export const INTERVALS: Provider = 'intervals.icu'

// Read only, as the connect screen promises: Activities, wellness, and the settings that hold the Thresholds.
export const INTERVALS_SCOPE = 'ACTIVITY:READ,WELLNESS:READ,SETTINGS:READ'

/** The Athlete's permission for TrainWise to read their data at a Provider. */
export interface Connection {
  readonly provider: Provider
  /** The Athlete's own ID at the Provider, which its webhooks name. */
  readonly providerAthleteId: string
  /** What the Athlete granted, as the Provider wrote it. */
  readonly scope: string
  readonly connectedAt: Date
  /** When Intervals.icu refused its token, or null while it works; a lost Connection is never called again. */
  readonly lostAt: Date | null
}

/** A Connection as it is stored, with its access token sealed. */
export interface StoredConnection extends Connection {
  readonly sealedAccessToken: string
}
