import {
  type Connection,
  HEVY,
  HEVY_SCOPE,
  type StoredConnection,
} from '../domain/connection'
import { LEFT_ROUTINE, type HevySlot } from '../domain/hevy'
import { type AskHevyPorts, askHevy, type HevyApi, hevyKey } from './ask-hevy'
import type { Claim } from './deliver-workouts'
import type { Secrets } from './ports'

export interface ConnectHevyPorts {
  readonly athleteId: string
  readonly hevy: Pick<HevyApi, 'userInfo'>
  readonly secrets: Pick<Secrets, 'sealToken'>
  /** Saves the Connection as the Athlete, in a transaction of its own. */
  readonly save: (connection: StoredConnection) => Promise<void>
  readonly now: () => Date
}

export type ConnectingHevy =
  | { readonly outcome: 'connected'; readonly connection: Connection }
  /** Hevy does not know the key, or it was revoked. */
  | { readonly outcome: 'refused' }
  | { readonly outcome: 'unavailable' }

/**
 * Connects Hevy with an API key the Athlete made in Hevy's settings, once
 * Hevy says it works, and keeps it sealed like an Intervals.icu token. Hevy
 * documents no OAuth, so the key is the Athlete's whole permission.
 */
export const connectHevy = async (
  ports: ConnectHevyPorts,
  apiKey: string
): Promise<ConnectingHevy> => {
  // Asked before any transaction opens, so a slow Hevy holds no connection.
  const user = await ports.hevy.userInfo(apiKey)
  if (user.outcome === 'refused' || user.outcome === 'routine limit')
    return { outcome: 'refused' }
  if (user.outcome !== 'answered') return { outcome: 'unavailable' }
  const connection: Connection = {
    provider: HEVY,
    providerAthleteId: user.value.id,
    scope: HEVY_SCOPE,
    connectedAt: ports.now(),
    lostAt: null,
  }
  await ports.save({
    ...connection,
    sealedAccessToken: await ports.secrets.sealToken(apiKey, ports.athleteId),
  })
  return { outcome: 'connected', connection }
}

/** A run that empties the routines holds the lease with this ID, so no run sending lands a session after it. */
export const LEAVING_LEASE = '0193f2c4-7a1e-7c3b-9d4e-5f6a7b8c9d0e'

export interface ClearHevyPorts extends AskHevyPorts {
  readonly hevy: Pick<HevyApi, 'updateRoutine'>
  readonly claim: (leaseId: string) => Promise<Claim>
  readonly slots: () => Promise<readonly HevySlot[]>
}

export type ClearingHevy = {
  readonly outcome:
    | 'cleared'
    | 'busy'
    | 'not connected'
    | 'lost'
    | 'unopenable'
    | 'refused'
    | 'unavailable'
}

/*
 * Empties and renames each routine TrainWise keeps in Hevy, so no stale
 * session waits in the gym after a disconnect or an erasure. Best effort:
 * leaving never waits on Hevy, and an emptied routine is one the Athlete
 * can delete. It keeps the lease, so no run lands a session after it.
 */
export const clearHevyRoutines = async (
  ports: ClearHevyPorts
): Promise<ClearingHevy> => {
  const claim = await ports.claim(LEAVING_LEASE)
  if (claim.outcome !== 'claimed') return claim
  const key = await hevyKey(ports)
  if (key.outcome !== 'opened') return key
  for (const slot of await ports.slots()) {
    const answer = await askHevy(
      key,
      ports.hevy.updateRoutine(
        key.apiKey,
        slot.routineId,
        slot.folderId,
        LEFT_ROUTINE
      )
    )
    if (answer.outcome === 'refused') return { outcome: 'refused' }
    if (answer.outcome !== 'answered' && answer.outcome !== 'missing')
      return { outcome: 'unavailable' }
  }
  return { outcome: 'cleared' }
}
