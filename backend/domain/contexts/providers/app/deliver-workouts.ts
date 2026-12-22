import type { GoalEvent, SeasonPlan } from '@/domain/engine'

import { dayIn } from '@/domain/platform/time-zone'

import {
  beforeDayOf,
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
    /** The Goal Events the Version was planned from, for each race's name and Priority. */
    readonly goalEvents: readonly GoalEvent[]
  } | null
  readonly deliveries: readonly Delivery[]
  /** The Athlete's IANA zone, or null while their phone has sent none. */
  readonly timeZone: string | null
}

/** The run that holds the Athlete's Connection for sending, and the Connection it holds. */
export interface Lease {
  readonly id: string
  readonly connectedAt: Date
}

/** Whether a run may send: only one at a time does, per Athlete. */
export type Claim =
  | {
      readonly outcome: 'claimed'
      readonly connectedAt: Date
      readonly scope: string
    }
  | { readonly outcome: 'busy' | 'not connected' | 'lost' }

/** Longer than a run can take, two requests of at most 10 seconds each and their waits, so a run that dies frees it. */
export const LEASE_MS = 2 * 60 * 1000

export interface DeliverWorkoutsPorts extends AskIntervalsPorts {
  readonly calendar: IntervalsCalendarApi
  readonly newLeaseId: () => string
  /** Takes the lease on the Athlete's working Connection until LEASE_MS from now, unless another run holds it. */
  readonly claim: (leaseId: string) => Promise<Claim>
  /** Reads, as the Athlete, in a transaction of its own. */
  readonly read: () => Promise<DeliveryState>
  /** Whether an Activity is matched to a Workout of the Athlete's on that day, read as they are. */
  readonly doneOn: (day: string) => Promise<boolean>
  /** Saves each Delivery's status while the lease holds; false once it does not. */
  readonly mark: (
    lease: Lease,
    deliveries: readonly Delivery[]
  ) => Promise<boolean>
  /**
   * Saves what Intervals.icu holds while the lease holds, and asks again if a
   * Version other than `versionId` is approved now. Once the lease is lost it
   * saves nothing, marks what it sent to be sent again, and asks again.
   */
  readonly settle: (
    lease: Lease,
    versionId: string | null,
    change: {
      readonly sent: readonly Delivery[]
      readonly forgotten: readonly string[]
    }
  ) => Promise<boolean>
  readonly release: (lease: Lease) => Promise<void>
}

/** A Workout's Delivery this run saved as sent or failed. */
export interface EndedDelivery {
  readonly key: string
  readonly status: 'sent' | 'failed'
  readonly failure: DeliveryFailure | null
  /** Whether it reached the calendar before its day began for the Athlete. */
  readonly inTime: boolean
}

/** What a Delivery came to; `unavailable` and `busy` are worth trying again, and `superseded` asked again itself. */
export type DeliveringWorkouts = (
  | {
      readonly outcome:
        | 'delivered'
        | 'in step'
        | 'no calendar access'
        | 'busy'
        | 'superseded'
    }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>
) & { readonly ended?: readonly EndedDelivery[] }

type Failed =
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>
  | { readonly outcome: 'no calendar access' }

const failureOf = (outcome: Failed['outcome']): DeliveryFailure => {
  if (outcome === 'unavailable') return 'unreachable'
  if (outcome === 'forbidden' || outcome === 'no calendar access')
    return 'no calendar access'
  return 'not connected'
}

/** The days a run may change: today only with a zone, and only while its Workout is not done yet. */
export const windowFor = async (
  ports: {
    readonly now: () => number
    readonly doneOn: (day: string) => Promise<boolean>
  },
  timeZone: string | null
) => {
  const now = new Date(ports.now())
  return deliveryWindow(
    now,
    timeZone,
    timeZone !== null && (await ports.doneOn(dayIn(now, timeZone)))
  )
}

/**
 * Brings the Athlete's Intervals.icu calendar in step with the next seven
 * days of their approved Season Plan, one run at a time. A lease rather than
 * a stamp the writes compare, which would find an older request out only
 * after it had changed the calendar.
 */
export const deliverWorkouts = async (
  ports: DeliverWorkoutsPorts
): Promise<DeliveringWorkouts> => {
  const leaseId = ports.newLeaseId()
  const claim = await ports.claim(leaseId)
  if (claim.outcome !== 'claimed') return claim
  const lease: Lease = { id: leaseId, connectedAt: claim.connectedAt }
  try {
    // Read only once the lease is held, so no run still sending an older plan can land after this one.
    const { approved, deliveries, timeZone } = await ports.read()
    const window = await windowFor(ports, timeZone)
    const wanted =
      approved === null
        ? []
        : wantedEvents(
            ports.athleteId,
            approved.plan,
            approved.goalEvents,
            window
          )
    const { send, remove, forget } = changesFor(wanted, deliveries, window)
    const versionId = approved?.versionId ?? null
    if (send.length === 0 && remove.length === 0) {
      if (forget.length > 0)
        await ports.settle(lease, versionId, {
          sent: [],
          forgotten: forget.map(({ key }) => key),
        })
      return { outcome: 'in step' }
    }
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
    const failed = async (outcome: Failed): Promise<DeliveringWorkouts> => {
      const failure = failureOf(outcome.outcome)
      const saved = await ports.mark(lease, marked('failed', failure))
      return {
        ...outcome,
        ended: saved
          ? send.map(({ key }) => ({
              key,
              status: 'failed',
              failure,
              inTime: false,
            }))
          : [],
      }
    }
    // Asking would only be refused, so the Athlete's budget is kept for what their Connection may do.
    if (!mayWriteCalendar(claim.scope))
      return await failed({ outcome: 'no calendar access' })
    if (!(await ports.mark(lease, marked('sending', null))))
      return { outcome: 'superseded' }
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
      if (upserted.outcome !== 'answered') return await failed(upserted)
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
      if (removed.outcome !== 'answered') return await failed(removed)
    }
    const settled = await ports.settle(lease, versionId, {
      sent: send.map(({ key, date, event, content }) => ({
        key,
        date,
        status: 'sent',
        failure: null,
        // An answer without the event's external ID, which the OpenAPI document allows, still means it is there, under the ID it had.
        eventId: ids.get(event.external_id) ?? known.get(key)?.eventId ?? null,
        content,
      })),
      forgotten: [...remove, ...forget].map(({ key }) => key),
    })
    if (!settled) return { outcome: 'superseded' }
    const now = new Date(ports.now())
    return {
      outcome: 'delivered',
      ended: send.map(({ key, date }) => ({
        key,
        status: 'sent',
        failure: null,
        inTime: beforeDayOf(date, now, timeZone),
      })),
    }
  } finally {
    await ports.release(lease)
  }
}
