import { type Connection, HEVY } from '../domain/connection'
import type { HevyExerciseTemplate } from '../domain/exercise-list'
import type { HevyRoutine, HevyWorkoutEvent } from '../domain/hevy'
import type { AthletesConnections, Secrets } from './ports'

/** How Hevy answered one request sent with the Athlete's access token. */
export type HevyAnswer<T> =
  | { readonly outcome: 'answered'; readonly value: T }
  /** Hevy did not take the token, as a 401 says; renewing it tells whether it was the token or the request. */
  | { readonly outcome: 'refused' }
  /** Hevy took the token but refused this one request, with this status, such as one outside the scopes of TrainWise's OAuth app. */
  | { readonly outcome: 'forbidden'; readonly status: number }
  /** A free account already holds the 4 routines Hevy allows it. */
  | { readonly outcome: 'routine limit' }
  /** Not there, such as a routine the Athlete deleted in Hevy. */
  | { readonly outcome: 'missing' }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }

type Page<K extends string, T> = { readonly pageCount: number } & {
  readonly [key in K]: readonly T[]
}

/** The parts of Hevy's API TrainWise uses, each with the Athlete's access token. */
export interface HevyApi {
  readonly folders: (
    accessToken: string,
    page: number
  ) => Promise<
    HevyAnswer<Page<'folders', { readonly id: number; readonly title: string }>>
  >
  readonly createFolder: (
    accessToken: string,
    title: string
  ) => Promise<HevyAnswer<{ id: number }>>
  readonly routines: (
    accessToken: string,
    page: number
  ) => Promise<
    HevyAnswer<
      Page<
        'routines',
        {
          readonly id: string
          readonly folderId: number | null
          readonly createdAt: string
        }
      >
    >
  >
  readonly createRoutine: (
    accessToken: string,
    folderId: number,
    routine: HevyRoutine
  ) => Promise<HevyAnswer<{ id: string }>>
  readonly updateRoutine: (
    accessToken: string,
    routineId: string,
    folderId: number,
    routine: HevyRoutine
  ) => Promise<HevyAnswer<null>>
  /** Workouts logged, changed or deleted since `since`, newest first, ten to a page. */
  readonly workoutEvents: (
    accessToken: string,
    since: string,
    page: number
  ) => Promise<HevyAnswer<Page<'events', HevyWorkoutEvent>>>
  /** The account's exercise templates, built-in and custom, a hundred to a page. */
  readonly exerciseTemplates: (
    accessToken: string,
    page: number
  ) => Promise<HevyAnswer<Page<'templates', HevyExerciseTemplate>>>
}

/** What Hevy's token endpoint grants: an hour's access token, and the one refresh token that renews it. */
export type HevyGrant =
  | {
      readonly outcome: 'granted'
      readonly accessToken: string
      readonly refreshToken: string
      readonly expiresInSeconds: number
      /** The Hevy account, which its webhooks name; a refresh leaves it out. */
      readonly userId?: string
    }
  | { readonly outcome: 'refused' }
  | { readonly outcome: 'unavailable' }

/** Hevy's OAuth endpoints, with TrainWise's client ID and secret. */
export interface HevyAuth {
  readonly authorizeUrl: (request: {
    readonly state: string
    readonly redirectUri: string
  }) => string
  readonly exchange: (request: {
    readonly code: string
    readonly redirectUri: string
  }) => Promise<HevyGrant>
  readonly refresh: (refreshToken: string) => Promise<HevyGrant>
}

/** Who may renew a Hevy Connection's token, since each refresh token works once. */
export interface HevyTokens {
  /** True when this job may renew the Connection made at `connectedAt`, until `until`; false while another does. */
  readonly claimRefresh: (
    connectedAt: Date,
    now: Date,
    until: Date
  ) => Promise<boolean>
  /** Saves the new pair, sealed, and lets go of the claim. */
  readonly saveRefreshed: (
    connectedAt: Date,
    tokens: {
      readonly sealedAccessToken: string
      readonly sealedRefreshToken: string
      readonly expiresAt: Date
    }
  ) => Promise<void>
  readonly releaseRefresh: (connectedAt: Date) => Promise<void>
}

export interface AskHevyPorts {
  readonly athleteId: string
  /** Each opens a transaction of its own, so none waits on Hevy. */
  readonly connections: Pick<AthletesConnections, 'find' | 'markLost'>
  readonly tokens: HevyTokens
  readonly auth: Pick<HevyAuth, 'refresh'>
  readonly secrets: Pick<Secrets, 'openToken' | 'sealToken'>
  readonly now: () => number
}

/** Why there is no answer from Hevy: no token to send, or Hevy's own reason. */
export type HevyFailure =
  | { readonly outcome: 'not connected' | 'lost' | 'unopenable' }
  /** Hevy did not renew the token, or another job is renewing it: try again shortly. */
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }
  | Extract<HevyAnswer<never>, { outcome: 'forbidden' | 'routine limit' }>

/** How asking Hevy came to an end: its answer, or why there is none. */
export type HevyAsked<T> =
  | Extract<HevyAnswer<T>, { outcome: 'answered' | 'missing' }>
  | HevyFailure

/** The Athlete's working Hevy access token, opened, or why there is none to use. */
export type HevyKey =
  | {
      readonly outcome: 'opened'
      readonly connection: Connection
      /** Sends one request with the access token, renewing it once if Hevy refuses it. */
      readonly ask: <T>(
        request: (accessToken: string) => Promise<HevyAnswer<T>>
      ) => Promise<HevyAsked<T>>
    }
  | Exclude<HevyFailure, { outcome: 'forbidden' | 'routine limit' }>

// Renewed this long before it runs out, so a token never expires halfway through a run.
const RENEW_BEFORE_MS = 5 * 60 * 1000

// Longer than one request to Hevy can take, so a claim outlives the renewal it guards.
const REFRESH_CLAIM_MS = 30 * 1000

type NoKey = Exclude<HevyKey, { outcome: 'opened' }>

/**
 * Opens the Athlete's access token, renewed first when it is about to run
 * out; a Connection already lost is never used again until they connect
 * again. Only a refresh Hevy refuses marks it lost: a request Hevy refuses
 * gets a renewed token once, and one refused even then was refused alone,
 * such as one outside the scopes of TrainWise's OAuth app, since Hevy does not
 * say whether that gets a 401 or a 403.
 */
export const hevyKey = async (ports: AskHevyPorts): Promise<HevyKey> => {
  const found = await ports.connections.find(HEVY)
  if (found === undefined) return { outcome: 'not connected' }
  if (found.lostAt !== null) return { outcome: 'lost' }
  const {
    sealedAccessToken,
    sealedRefreshToken: _refreshToken,
    expiresAt,
    ...connection
  } = found
  const open = (sealed: string) =>
    ports.secrets.openToken(sealed, ports.athleteId).catch(() => undefined)
  const release = () => ports.tokens.releaseRefresh(connection.connectedAt)
  let sealed = sealedAccessToken
  let accessToken = ''

  const use = async (sealedToken: string): Promise<NoKey | undefined> => {
    const opened = await open(sealedToken)
    if (opened === undefined) return { outcome: 'unopenable' }
    sealed = sealedToken
    accessToken = opened
    return undefined
  }

  const renew = async (): Promise<NoKey | undefined> => {
    const now = new Date(ports.now())
    const claimed = await ports.tokens.claimRefresh(
      connection.connectedAt,
      now,
      new Date(now.getTime() + REFRESH_CLAIM_MS)
    )
    if (!claimed)
      return {
        outcome: 'unavailable',
        retryAfterSeconds: REFRESH_CLAIM_MS / 1000,
      }
    // Read again under the claim, since another job may have renewed it since, spending the refresh token read before.
    const latest = await ports.connections.find(HEVY)
    if (latest?.connectedAt.getTime() !== connection.connectedAt.getTime()) {
      await release()
      return { outcome: 'not connected' }
    }
    if (latest.lostAt !== null) {
      await release()
      return { outcome: 'lost' }
    }
    if (latest.sealedAccessToken !== sealed) {
      await release()
      return use(latest.sealedAccessToken)
    }
    const refreshToken =
      latest.sealedRefreshToken == null
        ? undefined
        : await open(latest.sealedRefreshToken)
    if (refreshToken === undefined) {
      await release()
      return { outcome: 'unopenable' }
    }
    const grant = await ports.auth.refresh(refreshToken)
    if (grant.outcome === 'refused') {
      await ports.connections.markLost(
        HEVY,
        connection.connectedAt,
        new Date(ports.now())
      )
      return { outcome: 'lost' }
    }
    if (grant.outcome !== 'granted') {
      await release()
      return { outcome: 'unavailable' }
    }
    const renewed = await ports.secrets.sealToken(
      grant.accessToken,
      ports.athleteId
    )
    // Saved before the new access token is used, since the old refresh token no longer works; a crash before this loses the Connection at the next renewal.
    await ports.tokens.saveRefreshed(connection.connectedAt, {
      sealedAccessToken: renewed,
      sealedRefreshToken: await ports.secrets.sealToken(
        grant.refreshToken,
        ports.athleteId
      ),
      expiresAt: new Date(ports.now() + grant.expiresInSeconds * 1000),
    })
    sealed = renewed
    accessToken = grant.accessToken
    return undefined
  }

  const runsOut =
    expiresAt != null && expiresAt.getTime() - RENEW_BEFORE_MS <= ports.now()
  const failed = runsOut ? await renew() : await use(sealedAccessToken)
  if (failed !== undefined) return failed
  return {
    outcome: 'opened',
    connection,
    ask: async <T>(
      request: (token: string) => Promise<HevyAnswer<T>>
    ): Promise<HevyAsked<T>> => {
      const answer = await request(accessToken)
      if (answer.outcome !== 'refused') return answer
      const renewing = await renew()
      if (renewing !== undefined) return renewing
      const again = await request(accessToken)
      // Hevy took the token to renew it, so refusing it again is about this request alone.
      return again.outcome === 'refused'
        ? { outcome: 'forbidden', status: 401 }
        : again
    },
  }
}
