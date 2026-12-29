import type { ConsoleActivity, Bounded } from './console-delivery'
import type { AuditLine } from './console'
import type { ConsoleConnection, ConsoleDelivery } from './console-checks'

/** The kinds of event the Timeline tab filters by, in the order its chips stand. */
export const TIMELINE_KINDS = [
  'plan',
  'coach',
  'activity',
  'delivery',
  'sign-in',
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
  /** A Delivery that arrived or failed, or one still being sent. */
  | ({
      readonly kind: 'delivery'
      readonly provider: ConsoleConnection['provider']
      /** Null when not kept, so it may be a Workout or a race. */
      readonly goalEvent: boolean | null
    } & Omit<ConsoleDelivery, 'at' | 'goalEvent'>)
  | { readonly kind: 'sign-in' }
  | {
      readonly kind: 'connection'
      readonly provider: ConsoleConnection['provider']
      readonly became: 'made' | 'lost' | 'removed'
    }
  | {
      readonly kind: 'subscription'
      /** `access ended` is of what RevenueCat gave, bought or granted, when it is not in the history as a subscription. */
      readonly became:
        | 'started'
        | 'renewed'
        | 'plan changed'
        | 'renewal off'
        | 'renewal on'
        | 'ended'
        | 'access ended'
      /** Its time is when TrainWise learned of it, since RevenueCat gave none. */
      readonly learned: boolean
    }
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
