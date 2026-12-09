import { type Connection, HEVY } from '../domain/connection'
import type { HevyRoutine, HevyWorkoutEvent } from '../domain/hevy'
import type { AthletesConnections, Secrets } from './ports'

/** How Hevy answered one request sent with the Athlete's own API key. */
export type HevyAnswer<T> =
  | { readonly outcome: 'answered'; readonly value: T }
  /** The key no longer works, such as after the Athlete deleted it in Hevy. */
  | { readonly outcome: 'refused' }
  /** A free account already holds the 4 routines Hevy allows it. */
  | { readonly outcome: 'routine limit' }
  /** Not there, such as a routine the Athlete deleted in Hevy. */
  | { readonly outcome: 'missing' }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }

type Page<K extends string, T> = { readonly pageCount: number } & {
  readonly [key in K]: readonly T[]
}

/** The parts of Hevy's API TrainWise uses, each with the Athlete's API key. */
export interface HevyApi {
  readonly userInfo: (apiKey: string) => Promise<HevyAnswer<{ id: string }>>
  readonly folders: (
    apiKey: string,
    page: number
  ) => Promise<
    HevyAnswer<Page<'folders', { readonly id: number; readonly title: string }>>
  >
  readonly createFolder: (
    apiKey: string,
    title: string
  ) => Promise<HevyAnswer<{ id: number }>>
  readonly routines: (
    apiKey: string,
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
    apiKey: string,
    folderId: number,
    routine: HevyRoutine
  ) => Promise<HevyAnswer<{ id: string }>>
  readonly updateRoutine: (
    apiKey: string,
    routineId: string,
    folderId: number,
    routine: HevyRoutine
  ) => Promise<HevyAnswer<null>>
  /** Workouts logged, changed or deleted since `since`, newest first, ten to a page. */
  readonly workoutEvents: (
    apiKey: string,
    since: string,
    page: number
  ) => Promise<HevyAnswer<Page<'events', HevyWorkoutEvent>>>
}

export interface AskHevyPorts {
  readonly athleteId: string
  /** Each opens a transaction of its own, so none waits on Hevy. */
  readonly connections: Pick<AthletesConnections, 'find' | 'markLost'>
  readonly secrets: Pick<Secrets, 'openToken'>
  readonly now: () => number
}

/** The Athlete's working Hevy key, opened, or why there is none to use. */
export type HevyKey =
  | {
      readonly outcome: 'opened'
      readonly apiKey: string
      readonly connection: Connection
      /** Marks this Connection lost, once Hevy refused its key. */
      readonly lose: () => Promise<void>
    }
  | { readonly outcome: 'not connected' | 'lost' | 'unopenable' }

/** Opens the Athlete's API key; a Connection already lost is never used again until they connect again. */
export const hevyKey = async (ports: AskHevyPorts): Promise<HevyKey> => {
  const found = await ports.connections.find(HEVY)
  if (found === undefined) return { outcome: 'not connected' }
  if (found.lostAt !== null) return { outcome: 'lost' }
  const apiKey = await ports.secrets
    .openToken(found.sealedAccessToken, ports.athleteId)
    .catch(() => undefined)
  if (apiKey === undefined) return { outcome: 'unopenable' }
  const { sealedAccessToken: _key, ...connection } = found
  return {
    outcome: 'opened',
    apiKey,
    connection,
    lose: () =>
      ports.connections.markLost(
        HEVY,
        connection.connectedAt,
        new Date(ports.now())
      ),
  }
}

/** Asks Hevy, and marks the Connection lost once Hevy refuses its key. */
export const askHevy = async <T>(
  key: Extract<HevyKey, { outcome: 'opened' }>,
  asked: Promise<HevyAnswer<T>>
): Promise<HevyAnswer<T>> => {
  const answer = await asked
  if (answer.outcome === 'refused') await key.lose()
  return answer
}
