import { INTERVALS } from '../domain/connection'
import type { RequestBudget } from './import'
import type { AthletesConnections, IntervalsApi, Secrets } from './ports'

// The Athlete is waiting on the answer, so a busy budget leaves it for later rather than hold the request.
const LONGEST_WAIT_MS = 5_000

/**
 * Revokes unless another Athlete is connected to the account, `held`, or
 * someone is connecting just now, `connecting`, so no other Connection ends.
 */
export type RevokeAlone = (
  account: string,
  revoke: () => ReturnType<IntervalsApi['revoke']>
) => Promise<'revoked' | 'held' | 'connecting' | 'unavailable'>

export interface RevokePorts {
  readonly athleteId: string
  readonly connections: Pick<AthletesConnections, 'find'>
  readonly intervals: Pick<IntervalsApi, 'revoke'>
  readonly secrets: Pick<Secrets, 'openToken'>
  readonly alone: RevokeAlone
  readonly budget: RequestBudget
  readonly now: () => number
  readonly sleep: (ms: number) => Promise<void>
}

/** `later` leaves the token to revoke once the Athlete is erased. */
export interface Revoking {
  readonly outcome: 'revoked' | 'not connected' | 'unopenable' | 'later'
}

/*
 * Revokes the Athlete's Intervals.icu token before their account is erased,
 * so Intervals.icu stops listing TrainWise for them. A token Intervals.icu
 * already refuses counts as revoked, and one that does not open, such as one
 * sealed with an old key, can be used by nobody, so neither stops erasing.
 */
export const revokeBeforeErasure = async (
  ports: RevokePorts
): Promise<Revoking> => {
  const connection = await ports.connections.find(INTERVALS)
  if (connection === undefined) return { outcome: 'not connected' }
  const token = await ports.secrets
    .openToken(connection.sealedAccessToken, ports.athleteId)
    .catch(() => undefined)
  if (token === undefined) return { outcome: 'unopenable' }
  const waitMs = (await ports.budget.reserve(LONGEST_WAIT_MS)) - ports.now()
  if (waitMs > LONGEST_WAIT_MS) return { outcome: 'later' }
  if (waitMs > 0) await ports.sleep(waitMs)
  const revoked = await ports.alone(connection.providerAthleteId, () =>
    ports.intervals.revoke(token)
  )
  // An account another Athlete holds is settled later too, since that one may be erasing just now.
  return { outcome: revoked === 'revoked' ? 'revoked' : 'later' }
}
