import { type Approval, isCurrent } from '../domain/approval'
import {
  type Connection,
  HEVY,
  HEVY_SCOPE,
  type StoredConnection,
} from '../domain/connection'
import { LEFT_ROUTINE, type HevySlot } from '../domain/hevy'
import {
  type AskHevyPorts,
  type HevyApi,
  type HevyAuth,
  hevyKey,
} from './ask-hevy'
import type { Claim } from './deliver-workouts'
import type { Secrets } from './ports'

export interface ConnectHevyPorts {
  readonly athleteId: string
  readonly auth: Pick<HevyAuth, 'authorizeUrl' | 'exchange'>
  readonly secrets: Pick<
    Secrets,
    'sealToken' | 'newVerifier' | 'sealApproval' | 'openApproval'
  >
  /** The Athlete's Hevy Connection as it stands, to answer a retried request. */
  readonly find: () => Promise<StoredConnection | undefined>
  /** Saves the Connection as the Athlete, in a transaction of its own. */
  readonly save: (connection: StoredConnection) => Promise<void>
  readonly now: () => Date
}

export type ConnectingHevy =
  | { readonly outcome: 'connected'; readonly connection: Connection }
  /** The approval is too old or someone else's. */
  | { readonly outcome: 'expired' }
  /** Hevy did not take the code. */
  | { readonly outcome: 'refused' }
  | { readonly outcome: 'unavailable' }

/** Where to send the Athlete to let TrainWise into their Hevy account. */
export const startConnectingHevy = async (
  ports: ConnectHevyPorts,
  redirectUri: string
): Promise<string> => {
  // Hevy takes no PKCE, so the sealed state alone ties the return to the Athlete who started it; the verifier only fills the shape the sealed state shares with Intervals.icu's.
  const approval: Approval = {
    athleteId: ports.athleteId,
    verifier: ports.secrets.newVerifier(),
    issuedAt: ports.now(),
  }
  return ports.auth.authorizeUrl({
    state: await ports.secrets.sealApproval(approval),
    redirectUri,
  })
}

// Exchanged on the server, so the client secret never reaches the phone.
export const finishConnectingHevy = async (
  ports: ConnectHevyPorts,
  request: {
    readonly code: string
    readonly state: string
    readonly redirectUri: string
  }
): Promise<ConnectingHevy> => {
  const approval = await ports.secrets.openApproval(request.state)
  if (
    approval === undefined ||
    !isCurrent(approval, ports.athleteId, ports.now())
  )
    return { outcome: 'expired' }
  const grant = await ports.auth.exchange({
    code: request.code,
    redirectUri: request.redirectUri,
  })
  if (grant.outcome === 'granted' && grant.userId !== undefined) {
    const connectedAt = ports.now()
    const connection: Connection = {
      provider: HEVY,
      providerAthleteId: grant.userId,
      scope: HEVY_SCOPE,
      connectedAt,
      lostAt: null,
    }
    await ports.save({
      ...connection,
      sealedAccessToken: await ports.secrets.sealToken(
        grant.accessToken,
        ports.athleteId
      ),
      sealedRefreshToken: await ports.secrets.sealToken(
        grant.refreshToken,
        ports.athleteId
      ),
      expiresAt: new Date(
        connectedAt.getTime() + grant.expiresInSeconds * 1000
      ),
    })
    return { outcome: 'connected', connection }
  }
  if (grant.outcome === 'granted')
    throw new Error('Hevy granted a token without its user.')
  // A code works once, so a retried request whose first answer was lost finds the Connection it made.
  if (grant.outcome === 'refused') {
    const existing = await ports.find()
    if (existing !== undefined && existing.connectedAt >= approval.issuedAt) {
      const {
        sealedAccessToken: _access,
        sealedRefreshToken: _refresh,
        expiresAt: _expires,
        ...connection
      } = existing
      return { outcome: 'connected', connection }
    }
  }
  return { outcome: grant.outcome }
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
    const answer = await key.ask((accessToken) =>
      ports.hevy.updateRoutine(
        accessToken,
        slot.routineId,
        slot.folderId,
        LEFT_ROUTINE
      )
    )
    if (answer.outcome === 'lost' || answer.outcome === 'forbidden')
      return { outcome: 'refused' }
    if (answer.outcome !== 'answered' && answer.outcome !== 'missing')
      return { outcome: 'unavailable' }
  }
  return { outcome: 'cleared' }
}
