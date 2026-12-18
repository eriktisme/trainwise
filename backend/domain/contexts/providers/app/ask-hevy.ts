import { type Connection, HEVY } from '../domain/connection'
import type { HevyExerciseTemplate } from '../domain/exercise-list'
import type { HevyRoutine, HevyWorkoutEvent } from '../domain/hevy'
import type { AthletesConnections, Secrets } from './ports'

/** How Hevy answered one request sent with the Athlete's access token. */
export type HevyAnswer<T> =
  | { readonly outcome: 'answered'; readonly value: T }
  /** The token no longer works, such as after the Athlete removed TrainWise in Hevy. */
  | { readonly outcome: 'refused' }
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

/** The Athlete's working Hevy access token, opened, or why there is none to use. */
export type HevyKey =
  | {
      readonly outcome: 'opened'
      readonly accessToken: string
      readonly connection: Connection
      /** Marks this Connection lost, once Hevy refused its token. */
      readonly lose: () => Promise<void>
    }
  | { readonly outcome: 'not connected' | 'lost' | 'unopenable' }
  /** Hevy did not renew the token, or another job is renewing it: try again shortly. */
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }

// Renewed this long before it runs out, so a token never expires halfway through a run.
const RENEW_BEFORE_MS = 5 * 60 * 1000

// Longer than one request to Hevy can take, so a claim outlives the renewal it guards.
const REFRESH_CLAIM_MS = 30 * 1000

/**
 * Opens the Athlete's access token, renewed first when it is about to run
 * out; a Connection already lost is never used again until they connect again.
 */
export const hevyKey = async (ports: AskHevyPorts): Promise<HevyKey> => {
  const found = await ports.connections.find(HEVY)
  if (found === undefined) return { outcome: 'not connected' }
  if (found.lostAt !== null) return { outcome: 'lost' }
  const open = (sealed: string) =>
    ports.secrets.openToken(sealed, ports.athleteId).catch(() => undefined)
  const { sealedAccessToken, sealedRefreshToken, expiresAt, ...connection } =
    found
  const lose = () =>
    ports.connections.markLost(
      HEVY,
      connection.connectedAt,
      new Date(ports.now())
    )
  const opened = (accessToken: string): HevyKey => ({
    outcome: 'opened',
    accessToken,
    connection,
    lose,
  })
  if (
    expiresAt == null ||
    expiresAt.getTime() - RENEW_BEFORE_MS > ports.now()
  ) {
    const accessToken = await open(sealedAccessToken)
    return accessToken === undefined
      ? { outcome: 'unopenable' }
      : opened(accessToken)
  }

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
  const refreshToken =
    sealedRefreshToken == null ? undefined : await open(sealedRefreshToken)
  if (refreshToken === undefined) {
    await ports.tokens.releaseRefresh(connection.connectedAt)
    return { outcome: 'unopenable' }
  }
  const grant = await ports.auth.refresh(refreshToken)
  if (grant.outcome === 'refused') {
    await lose()
    return { outcome: 'lost' }
  }
  if (grant.outcome !== 'granted') {
    await ports.tokens.releaseRefresh(connection.connectedAt)
    return { outcome: 'unavailable' }
  }
  // Saved before the new access token is used, since the old refresh token no longer works.
  await ports.tokens.saveRefreshed(connection.connectedAt, {
    sealedAccessToken: await ports.secrets.sealToken(
      grant.accessToken,
      ports.athleteId
    ),
    sealedRefreshToken: await ports.secrets.sealToken(
      grant.refreshToken,
      ports.athleteId
    ),
    expiresAt: new Date(ports.now() + grant.expiresInSeconds * 1000),
  })
  return opened(grant.accessToken)
}

/** Asks Hevy, and marks the Connection lost once Hevy refuses its token. */
export const askHevy = async <T>(
  key: Extract<HevyKey, { outcome: 'opened' }>,
  asked: Promise<HevyAnswer<T>>
): Promise<HevyAnswer<T>> => {
  const answer = await asked
  if (answer.outcome === 'refused') await key.lose()
  return answer
}
