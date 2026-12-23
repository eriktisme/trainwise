import { z } from 'zod'

import { INTERVALS } from '../domain/connection'
import { type Delivery, deliveryWindow, externalIdOf } from '../domain/delivery'
import { type IntervalsCalendarApi, LEASE_MS } from './deliver-workouts'
import type { RequestBudget } from './import'
import type { AthletesConnections, IntervalsApi, Secrets } from './ports'
import type { RevokeAlone } from './revoke'

const LONGEST_WAIT_MS = 5_000
/** From this many hourly runs on, the token is revoked even while its events cannot be deleted. */
const PASSES_FOR_EVENTS = 3

/** What ending the connection at Intervals.icu needs once the Athlete is erased; stored only sealed, bound to its own random ID. */
const Sealed = z.object({
  token: z.string(),
  account: z.string(),
  // Only once a run that was sending Workouts has ended, so no event lands after they are deleted.
  notBefore: z.number(),
  events: z.array(z.object({ date: z.string(), externalId: z.string() })),
})

export interface Revocation {
  readonly id: string
  readonly sealed: string
}

// The Athlete's time zone is erased with them, so only days begun nowhere yet count as still to come.
const firstDayToCome = (now: number) => deliveryWindow(new Date(now), null).from

/** Seals what a later revocation needs, or nothing when there is no token anyone could use. */
export const sealRevocation = async (ports: {
  readonly athleteId: string
  readonly connections: Pick<AthletesConnections, 'find'>
  readonly deliveries: () => Promise<readonly Delivery[]>
  readonly secrets: Pick<Secrets, 'openToken' | 'sealToken'>
  readonly newId: () => string
  readonly now: () => number
}): Promise<Revocation | undefined> => {
  const connection = await ports.connections.find(INTERVALS)
  if (connection === undefined) return undefined
  const token = await ports.secrets
    .openToken(connection.sealedAccessToken, ports.athleteId)
    .catch(() => undefined)
  if (token === undefined) return undefined
  const from = firstDayToCome(ports.now())
  const content: z.infer<typeof Sealed> = {
    token,
    account: connection.providerAthleteId,
    notBefore: ports.now() + LEASE_MS,
    events: (await ports.deliveries())
      .filter(({ date }) => date >= from)
      .map(({ date, key }) => ({
        date,
        externalId: externalIdOf(ports.athleteId, key),
      })),
  }
  const id = ports.newId()
  return {
    id,
    sealed: await ports.secrets.sealToken(JSON.stringify(content), id),
  }
}

export interface RevokeLaterPorts {
  readonly kept: readonly (Revocation & { readonly passes: number })[]
  readonly forget: (id: string) => Promise<void>
  readonly alone: RevokeAlone
  readonly intervals: Pick<IntervalsApi, 'revoke'>
  readonly calendar: Pick<IntervalsCalendarApi, 'remove'>
  readonly secrets: Pick<Secrets, 'openToken'>
  readonly budget: RequestBudget
  /** When this run was due. */
  readonly at: number
  readonly now: () => number
  readonly sleep: (ms: number) => Promise<void>
}

export interface RevokingLater {
  readonly ended: number
  readonly left: number
  /** Kept though they do not open with the Worker's key, which is TrainWise's to put right. */
  readonly unopenable: number
}

/*
 * Ends the connections of erased Athletes at Intervals.icu: their events
 * still to come first, then the token. The first request it does not answer
 * ends the run. Every step may run twice: an event already gone is done, and
 * a token already revoked is refused, which counts as revoked. A token whose
 * account an Athlete is connected to again is only forgotten.
 */
export const revokeLater = async (
  ports: RevokeLaterPorts
): Promise<RevokingLater> => {
  let ended = 0
  let unopenable = 0
  const mayAsk = async () => {
    const waitMs = (await ports.budget.reserve(LONGEST_WAIT_MS)) - ports.now()
    if (waitMs > LONGEST_WAIT_MS) return false
    if (waitMs > 0) await ports.sleep(waitMs)
    return true
  }
  const from = firstDayToCome(ports.at)
  for (const { id, sealed, passes } of ports.kept) {
    const opened = await ports.secrets
      .openToken(sealed, id)
      .catch(() => undefined)
    if (opened === undefined) {
      unopenable += 1
      continue
    }
    const { token, account, notBefore, events } = Sealed.parse(
      JSON.parse(opened)
    )
    if (ports.at < notBefore) continue
    const toCome = events.filter(({ date }) => date >= from)
    if (toCome.length > 0) {
      if (!(await mayAsk())) break
      const removed = await ports.calendar.remove({
        accessToken: token,
        externalIds: toCome.map(({ externalId }) => externalId),
      })
      if (removed.outcome === 'rate limited') {
        await ports.budget.pauseUntil(ports.now() + removed.retryAfterMs)
        break
      }
      if (removed.outcome === 'unavailable' && passes < PASSES_FOR_EVENTS) break
    }
    if (!(await mayAsk())) break
    const outcome = await ports.alone(account, () =>
      ports.intervals.revoke(token)
    )
    if (outcome === 'unavailable') break
    if (outcome === 'connecting') continue
    await ports.forget(id)
    ended += 1
  }
  return { ended, left: ports.kept.length - ended, unopenable }
}
