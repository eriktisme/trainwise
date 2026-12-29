import type { ConsoleActivity, Bounded } from './console-delivery'
import type { AuditLine } from './console'
import type { ConsoleConnection, ConsoleDelivery } from './console-checks'

/** The kinds of event the Timeline tab filters by, in the order its chips stand. */
export const TIMELINE_KINDS = [
  'plan',
  'coach',
  'activity',
  'delivery',
  'connection',
  'subscription',
  'support',
] as const

export type TimelineKind = (typeof TIMELINE_KINDS)[number]

/** What happened, without anything that can hold health data or the Athlete's own words. */
export type TimelineWhat =
  | {
      readonly kind: 'plan'
      /** A `draft` is a whole Season Plan and a `proposal` a change to part of one. */
      readonly of: 'first plan' | 'draft' | 'proposal'
      readonly became: 'drafted' | 'accepted' | 'declined'
    }
  | {
      readonly kind: 'coach'
      readonly costMicros: number
      /** The most its running call may still add, which the Spend Cap counts until the call ends. */
      readonly heldMicros: number
    }
  /** An Activity as TrainWise first stored it, with what it is matched to now. */
  | ({ readonly kind: 'activity'; readonly unmatched: boolean } & Pick<
      ConsoleActivity,
      'date' | 'sport'
    >)
  /** The last change of a Delivery; what it was before is not kept. */
  | ({
      readonly kind: 'delivery'
      readonly provider: ConsoleConnection['provider']
    } & Omit<ConsoleDelivery, 'at'>)
  | {
      readonly kind: 'connection'
      readonly provider: ConsoleConnection['provider']
      readonly became: 'made' | 'lost'
    }
  /** The end of access RevenueCat gave, bought or granted, the only change of it whose time is stored. */
  | { readonly kind: 'subscription'; readonly became: 'ended' }
  | ({ readonly kind: 'support' } & Pick<
      AuditLine,
      'operator' | 'action' | 'reason' | 'ticketNumber'
    >)

export type TimelineEvent = TimelineWhat & {
  /** An ISO time in UTC. */
  readonly at: string
  /** The day it was then where the Athlete is, as YYYY-MM-DD. */
  readonly day: string
}

/** What an Athlete's Timeline tab shows. */
export interface TimelineTab {
  /** The IANA zone the phone last sent, or null when it sent none and the days are counted in UTC. */
  readonly timeZone: string | null
  /** Newest first: everything together, and each kind alone, which reaches further back than its share of everything. */
  readonly events: Readonly<
    Record<'all' | TimelineKind, Bounded<TimelineEvent>>
  >
}
