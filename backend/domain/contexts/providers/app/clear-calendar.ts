import { INTERVALS } from '../domain/connection'
import { type Delivery, externalIdOf } from '../domain/delivery'
import type { Claim, IntervalsCalendarApi } from './deliver-workouts'
import { LEASE_MS, windowFor } from './deliver-workouts'
import type { RequestBudget } from './import'
import type { AthletesConnections, Secrets } from './ports'

// Someone is waiting on the answer, so a busy budget sends them back rather than hold the request.
const LONGEST_WAIT_MS = 5_000
// Intervals.icu gave no Retry-After.
const RETRY_AFTER_SECONDS = 60

/** One fixed lease, so clearing again after a failure takes it back, and every run of sending waits until the Connection is gone. */
export const CLEARING_LEASE = '00000000-0000-4000-8000-00000000c1ea'

export interface ClearCalendarPorts {
  readonly athleteId: string
  readonly claim: (leaseId: string) => Promise<Claim>
  /** Each opens a transaction of its own, as the Athlete. */
  readonly deliveries: () => Promise<readonly Delivery[]>
  readonly forget: (keys: readonly string[]) => Promise<void>
  /** The Athlete's IANA zone, or null while their phone has sent none. */
  readonly timeZone: () => Promise<string | null>
  readonly doneOn: (day: string) => Promise<boolean>
  readonly connections: Pick<AthletesConnections, 'find'>
  readonly secrets: Pick<Secrets, 'openToken'>
  readonly calendar: Pick<IntervalsCalendarApi, 'remove'>
  readonly budget: RequestBudget
  readonly now: () => number
  readonly sleep: (ms: number) => Promise<void>
}

/** Whether TrainWise's events are off the calendar; only `unavailable` is worth trying again. */
export type Clearing =
  | {
      readonly outcome:
        | 'cleared'
        | 'not connected'
        | 'lost'
        | 'refused'
        | 'unopenable'
    }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds: number }

/** Deletes TrainWise's events of the days still to come from the Athlete's Intervals.icu calendar, before their token goes. */
export const clearCalendar = async (
  ports: ClearCalendarPorts
): Promise<Clearing> => {
  const claim = await ports.claim(CLEARING_LEASE)
  // A run is sending; it may land after a deletion, so this waits for it to finish.
  if (claim.outcome === 'busy')
    return { outcome: 'unavailable', retryAfterSeconds: LEASE_MS / 1000 }
  if (claim.outcome !== 'claimed') return { outcome: claim.outcome }
  const { from } = await windowFor(ports, await ports.timeZone())
  const doomed = (await ports.deliveries()).filter(({ date }) => date >= from)
  if (doomed.length === 0) return { outcome: 'cleared' }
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
  const removed = await ports.calendar.remove({
    accessToken: token,
    providerAthleteId: connection.providerAthleteId,
    externalIds: doomed.map(({ key }) => externalIdOf(ports.athleteId, key)),
  })
  if (removed.outcome === 'answered') {
    await ports.forget(doomed.map(({ key }) => key))
    return { outcome: 'cleared' }
  }
  // The token no longer writes the calendar, so nothing could delete them.
  if (removed.outcome === 'refused' || removed.outcome === 'forbidden')
    return { outcome: 'refused' }
  if (removed.outcome === 'rate limited') {
    await ports.budget.pauseUntil(ports.now() + removed.retryAfterMs)
    return {
      outcome: 'unavailable',
      retryAfterSeconds: Math.ceil(removed.retryAfterMs / 1000),
    }
  }
  return { outcome: 'unavailable', retryAfterSeconds: RETRY_AFTER_SECONDS }
}
