import { INTERVALS } from '../domain/connection'
import type { RequestBudget } from './import'
import type { AthletesConnections, IntervalsApi, Secrets } from './ports'

// The Athlete is waiting on the answer, so a busy budget sends them back to try again rather than hold the request.
const LONGEST_WAIT_MS = 5_000
// Intervals.icu gave no Retry-After, so the Athlete is asked to try again after a minute.
const RETRY_AFTER_SECONDS = 60

export interface RevokePorts {
  readonly athleteId: string
  readonly connections: Pick<AthletesConnections, 'find'>
  readonly intervals: Pick<IntervalsApi, 'revoke'>
  readonly secrets: Pick<Secrets, 'openToken'>
  readonly budget: RequestBudget
  readonly now: () => number
  readonly sleep: (ms: number) => Promise<void>
}

/** Whether erasing may go on: only `unavailable` stops it, so a retry revokes the token before it is deleted. */
export type Revoking =
  | {
      readonly outcome: 'revoked' | 'not connected' | 'unopenable'
    }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds: number }

/*
 * Revokes the Athlete's Intervals.icu token before their account is erased,
 * so Intervals.icu stops listing TrainWise for them. A token Intervals.icu
 * already refuses counts as revoked, and one that does not open, such as one
 * sealed with an old key, can be used by nobody, so neither stops erasing.
 * It holds no transaction while it asks Intervals.icu.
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
  if (waitMs > LONGEST_WAIT_MS)
    return {
      outcome: 'unavailable',
      retryAfterSeconds: Math.ceil(waitMs / 1000),
    }
  if (waitMs > 0) await ports.sleep(waitMs)
  return (await ports.intervals.revoke(token)) === 'revoked'
    ? { outcome: 'revoked' }
    : { outcome: 'unavailable', retryAfterSeconds: RETRY_AFTER_SECONDS }
}
