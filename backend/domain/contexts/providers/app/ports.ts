import type { Approval } from '../domain/approval'
import type { Provider, StoredConnection } from '../domain/connection'
import type { IntervalsAthlete } from '../domain/intervals-thresholds'

/** The Connections of the one Athlete the repository was made for. */
export interface AthletesConnections {
  readonly find: (provider: Provider) => Promise<StoredConnection | undefined>
  /** Replaces the Athlete's Connection to the same Provider, if there is one, as Intervals.icu replaces its token on each new approval. */
  readonly save: (connection: StoredConnection) => Promise<void>
  /** Deletes the Athlete's Connection to the Provider, and answers what it held. */
  readonly take: (provider: Provider) => Promise<StoredConnection | undefined>
  /** Marks the Connection made at `connectedAt` lost, so a newer one is never marked for an older token. */
  readonly markLost: (
    provider: Provider,
    connectedAt: Date,
    at: Date
  ) => Promise<void>
}

/** Keeps tokens and approvals unreadable to anyone without the Worker's key. */
export interface Secrets {
  readonly newVerifier: () => string
  readonly challengeOf: (verifier: string) => Promise<string>
  /** Bound to the Athlete, so a sealed token copied to another row does not open. */
  readonly sealToken: (token: string, athleteId: string) => Promise<string>
  readonly openToken: (sealed: string, athleteId: string) => Promise<string>
  readonly sealApproval: (approval: Approval) => Promise<string>
  /** Undefined for a state the key did not seal, such as one someone made up. */
  readonly openApproval: (state: string) => Promise<Approval | undefined>
}

export type Exchange =
  | {
      readonly outcome: 'granted'
      readonly accessToken: string
      readonly scope: string
      readonly providerAthleteId: string
    }
  | { readonly outcome: 'refused' }
  | { readonly outcome: 'unavailable' }

export interface IntervalsApi {
  readonly authorizeUrl: (request: {
    readonly state: string
    readonly challenge: string
    readonly redirectUri: string
    readonly scope: string
  }) => string
  readonly exchange: (request: {
    readonly code: string
    readonly verifier: string
    readonly redirectUri: string
  }) => Promise<Exchange>
  /** A token Intervals.icu no longer knows counts as revoked. */
  readonly revoke: (accessToken: string) => Promise<'revoked' | 'unavailable'>
}

export type AthleteRead =
  | {
      readonly outcome: 'found'
      readonly athlete: IntervalsAthlete
    }
  | { readonly outcome: 'refused' }
  /** Intervals.icu answered 429, asking TrainWise to wait this long, from its Retry-After. */
  | { readonly outcome: 'rate limited'; readonly retryAfterMs: number }
  | { readonly outcome: 'unavailable' }

/** What Intervals.icu holds about the Athlete, read with their own token. */
export interface IntervalsAthleteApi {
  readonly athlete: (
    accessToken: string,
    providerAthleteId: string
  ) => Promise<AthleteRead>
}
