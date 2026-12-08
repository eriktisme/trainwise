import type { SeasonPlan } from '@/domain/engine'

import { INTERVALS } from '../domain/connection'
import {
  changesFor,
  type Delivery,
  type DeliveryFailure,
  deliveryWindow,
  externalIdOf,
  type IntervalsEvent,
  mayWriteCalendar,
  wantedEvents,
} from '../domain/delivery'
import {
  type AskIntervalsPorts,
  type Asking,
  askIntervals,
  type IntervalsAnswer,
} from './ask-intervals'

/** The Athlete's calendar at Intervals.icu, written with their own token. */
export interface IntervalsCalendarApi {
  /** Creates each event, or updates the one TrainWise made with the same external ID; answers each one's ID by external ID. */
  readonly upsert: (request: {
    readonly accessToken: string
    readonly providerAthleteId: string
    readonly events: readonly IntervalsEvent[]
  }) => Promise<IntervalsAnswer<ReadonlyMap<string, string>>>
  /** Deletes the events TrainWise made with these external IDs; one already gone is ignored. */
  readonly remove: (request: {
    readonly accessToken: string
    readonly providerAthleteId: string
    readonly externalIds: readonly string[]
  }) => Promise<IntervalsAnswer<null>>
}

/** The approved Season Plan, by its Version, and the Deliveries kept for it. */
export interface DeliveryState {
  readonly approved: {
    readonly versionId: string
    readonly plan: SeasonPlan
  } | null
  readonly deliveries: readonly Delivery[]
}

export interface DeliverWorkoutsPorts extends AskIntervalsPorts {
  readonly calendar: IntervalsCalendarApi
  /** Reads, as the Athlete, in a transaction of its own. */
  readonly read: () => Promise<DeliveryState>
  /** Saves each Delivery's status, as the Athlete, in a transaction of its own. */
  readonly mark: (deliveries: readonly Delivery[]) => Promise<void>
  /**
   * Saves what Intervals.icu now holds, in a transaction of its own, only
   * while the Connection made at `connectedAt` still stands. If another
   * Version was approved since `versionId` was read, it asks for another
   * Delivery, so the newer plan is sent too.
   */
  readonly settle: (
    connectedAt: Date,
    versionId: string | null,
    change: {
      readonly sent: readonly Delivery[]
      readonly forgotten: readonly string[]
    }
  ) => Promise<void>
}

/** What a Delivery came to; only `unavailable` is worth trying again. */
export type DeliveringWorkouts =
  | { readonly outcome: 'delivered' | 'in step' | 'no calendar access' }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>

const failureOf = (
  outcome: Exclude<DeliveringWorkouts['outcome'], 'delivered' | 'in step'>
): DeliveryFailure => {
  if (outcome === 'unavailable') return 'unreachable'
  if (outcome === 'forbidden' || outcome === 'no calendar access')
    return 'no calendar access'
  return 'not connected'
}

/*
 * Brings the Athlete's Intervals.icu calendar in step with their approved
 * Season Plan for the next seven days: each run and ride is sent under an
 * external ID of its own, so sending it again updates it rather than adding
 * another, and one no longer planned is deleted there. A Draft is never sent.
 */
export const deliverWorkouts = async (
  ports: DeliverWorkoutsPorts
): Promise<DeliveringWorkouts> => {
  const window = deliveryWindow(new Date(ports.now()))
  const { approved, deliveries } = await ports.read()
  const wanted =
    approved === null
      ? []
      : wantedEvents(ports.athleteId, approved.plan, window)
  const { send, remove, forget } = changesFor(wanted, deliveries, window)
  if (send.length === 0 && remove.length === 0) return { outcome: 'in step' }
  const connection = await ports.connections.find(INTERVALS)
  if (connection === undefined) return { outcome: 'not connected' }
  if (connection.lostAt !== null) return { outcome: 'lost' }
  const known = new Map(deliveries.map((each) => [each.key, each]))
  const marked = (
    status: Delivery['status'],
    failure: DeliveryFailure | null
  ): Delivery[] =>
    send.map(({ key, date }) => ({
      key,
      date,
      status,
      failure,
      eventId: known.get(key)?.eventId ?? null,
      content: known.get(key)?.content ?? null,
    }))
  const failed = async <T extends DeliveringWorkouts>(outcome: T) => {
    if (outcome.outcome !== 'delivered' && outcome.outcome !== 'in step')
      await ports.mark(marked('failed', failureOf(outcome.outcome)))
    return outcome
  }
  // Asking would only be refused, so the Athlete's budget is kept for what their Connection may do.
  if (!mayWriteCalendar(connection.scope))
    return failed({ outcome: 'no calendar access' })
  await ports.mark(marked('sending', null))
  let ids: ReadonlyMap<string, string> = new Map()
  if (send.length > 0) {
    const upserted = await askIntervals(
      ports,
      (accessToken, providerAthleteId) =>
        ports.calendar.upsert({
          accessToken,
          providerAthleteId,
          events: send.map(({ event }) => event),
        })
    )
    if (upserted.outcome !== 'answered') return failed(upserted)
    ids = upserted.value
  }
  if (remove.length > 0) {
    const removed = await askIntervals(
      ports,
      (accessToken, providerAthleteId) =>
        ports.calendar.remove({
          accessToken,
          providerAthleteId,
          externalIds: remove.map(({ key }) =>
            externalIdOf(ports.athleteId, key)
          ),
        })
    )
    if (removed.outcome !== 'answered') return failed(removed)
  }
  await ports.settle(connection.connectedAt, approved?.versionId ?? null, {
    sent: send.map(({ key, date, event, content }) => {
      const eventId = ids.get(event.external_id)
      if (eventId === undefined)
        throw new Error('Intervals.icu answered without an event it was sent.')
      return { key, date, status: 'sent', failure: null, eventId, content }
    }),
    forgotten: [...remove, ...forget].map(({ key }) => key),
  })
  return { outcome: 'delivered' }
}
