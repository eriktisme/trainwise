import { z } from 'zod'

import type { AthleteChecks } from './console-checks'
import type { DeliveryTab } from './console-delivery'
import type { HealthData } from './console-health'
import type { SeasonPlanTab } from './console-plan'
import type { SubscriptionTab } from './console-subscription'
import {
  type Ticket,
  type TicketFilter,
  type TicketMove,
  TicketNumber,
  type TicketsPage,
  type TicketReplied,
  type TicketReplyDraft,
  type TicketState,
  type EmailOutcome,
} from './console-tickets'
import type { TimelineTab } from './console-timeline'

/** An Athlete as the support console shows them, never with anything from their health data. */
export interface ConsoleAthlete {
  readonly id: string
  /** The instant their Athlete was made, as ISO 8601. */
  readonly signedUpAt: string
  readonly synthetic: boolean
}

/** An Athlete's page as it opens: who they are, and what may be wrong. Each tab reads its own part later. */
export interface AthletePage {
  readonly athlete: ConsoleAthlete
  readonly checks: AthleteChecks
}

/** Why an operator looks at an Athlete or acts for them: a closed list, since free text would gather personal data. */
export const AUDIT_REASONS = [
  'answering_ticket',
  'incident',
  'athlete_asked_by_email',
  'checking_fix',
] as const

export type AuditReason = (typeof AUDIT_REASONS)[number]

/** What an operator did in the console, as its audit line names it. */
export const AUDIT_ACTIONS = [
  'searched',
  'opened_athlete',
  'opened_audit_tab',
  'opened_delivery_tab',
  'opened_plan_tab',
  'opened_subscription_tab',
  'opened_timeline_tab',
  'opened_health_data',
  'read_health_data',
  'closed_health_data',
  'asked_for_activities',
  'asked_for_delivery',
  'asked_for_access',
  'ran_checks_again',
  'opened_ticket',
  'closed_ticket',
  'reopened_ticket',
  'replied_to_ticket',
  'emailed_to_connect_again',
  'asked_to_raise_spend_cap',
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

/** Why, as the operator chose it, which every look at an Athlete carries. */
export const AuditWhy = z.object({
  reason: z.enum(AUDIT_REASONS),
  ticketNumber: TicketNumber.optional(),
})

export type AuditWhy = z.infer<typeof AuditWhy>

/** Why an operator opens an Athlete's health data, which always names its ticket. */
export const HealthWhy = AuditWhy.required({ ticketNumber: true })

export type HealthWhy = z.infer<typeof HealthWhy>

/** What became of asking an Athlete to connect again. */
export type ConnectAgain =
  | EmailOutcome
  | {
      readonly outcome:
        | 'synthetic'
        | 'nothing lost'
        /** Within the last minute. */
        | 'already asked'
        | 'no address'
        /** Clerk, which has the address, gave no answer. */
        | 'unavailable'
    }

/** What an operator may have done again, named by the check it changes. */
export const DoneAgain = z.enum(['activities', 'delivery', 'access'])

export type DoneAgain = z.infer<typeof DoneAgain>

/** What became of doing something again, with every check as it stands after. */
export type DidAgain =
  /** Nothing was asked, since a Synthetic Athlete has no account anywhere. */
  | { readonly outcome: 'synthetic' }
  | {
      /** `running` when it was not over in the time the operator waits; it goes on by itself. `gave up` after its last try. */
      readonly outcome: 'ran' | 'running' | 'gave up'
      /** Whether the same was asked less than a minute before, which this then waited for instead. */
      readonly alreadyAsked: boolean
      readonly checks: AthleteChecks
    }

/** Raising one Athlete's Spend Cap for the month the operator sees. */
export const SpendCapRaise = z.object({
  /** The cap it becomes, in millionths of a dollar. */
  capMicros: z.number().int().positive(),
  /** The day the month shown starts over, as YYYY-MM-DD, so a raise never lands on the next one. */
  resetsOn: z.iso.date(),
})

export type SpendCapRaise = z.infer<typeof SpendCapRaise>

/** Why a raise was refused: a cap no Athlete may have, one below what theirs is now, or a month that is over. */
export type SpendCapRefusal = 'out of range' | 'below their cap' | 'month over'

/** What became of raising a Spend Cap, with every check as it stands after; `raised already` when it was this high, as after a second press. */
export type RaisedSpendCap =
  | { readonly outcome: 'synthetic' }
  | {
      readonly outcome: 'raised' | 'raised already' | SpendCapRefusal
      readonly checks: AthleteChecks
    }

/** One line of the audit log. */
export interface AuditLine {
  /** Higher for a later line. */
  readonly id: number
  readonly operator: string
  /** An ISO time in UTC. */
  readonly at: string
  /** Null for a search that found no one; once erased, a random ID that points to no one. */
  readonly athleteId: string | null
  readonly erased: boolean
  readonly action: AuditAction
  readonly reason: AuditReason
  readonly ticketNumber: number | null
}

/** Which lines the Audit log page shows; the days are in UTC, both included. */
export const AuditFilter = z.object({
  operator: z.string().max(254).optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  from: z.iso.date().optional(),
  until: z.iso.date().optional(),
  /** Only lines older than this one, for the next page. */
  before: z.number().int().positive().optional(),
})

export type AuditFilter = z.infer<typeof AuditFilter>

/** One page of one Athlete's lines, newest first. */
export interface AuditTab {
  readonly lines: readonly AuditLine[]
  /** What `before` takes for the next page; null on the last. */
  readonly older: number | null
}

/** One page of the audit log. */
export interface AuditPage extends AuditTab {
  /** Everyone with a line in the whole log, to filter by. */
  readonly operators: readonly string[]
}

/** What a search answers; `unavailable` means Clerk did not answer, which says nothing about whether the Athlete exists. */
export type ConsoleSearch =
  | { readonly outcome: 'found'; readonly athlete: ConsoleAthlete }
  | { readonly outcome: 'ticket'; readonly ticketNumber: number }
  | { readonly outcome: 'not found' }
  | { readonly outcome: 'unavailable' }
  /** A name, half an id or nothing at all, so no one was looked up. */
  | { readonly outcome: 'not a query' }

/** What the console's Worker may ask the backend over its service binding; `operator` is the email Access verified, never one the browser sent. */
export interface ConsoleBackend {
  /** Writes an audit line with the look, its checks included; null, and no line, when there is no such Athlete. */
  athlete(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<AthletePage | null>
  /**
   * Finds one Athlete by their exact email, their id or a ticket number, writing one audit line whether or not it finds them.
   * Text that is none of those looks no one up and writes no line.
   * `query` may be an email, so it goes in no log, line or error.
   */
  search(operator: string, why: AuditWhy, query: string): Promise<ConsoleSearch>
  /** One Athlete's lines, newest first, from `before` on when given; reading them writes a line of its own. */
  auditLinesOf(
    operator: string,
    why: AuditWhy,
    athleteId: string,
    before?: number
  ): Promise<AuditTab | null>
  /** One Athlete's Connections, recent Activities and Deliveries; reading them writes a line. */
  deliveryOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<DeliveryTab | null>
  /** One Athlete's Week, Goal Events, Versions and Proposals, with nothing that can hold health data; null when there is no such Athlete. */
  seasonPlanOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<SeasonPlanTab | null>
  /** One Athlete's stored Entitlement beside what RevenueCat says now, and their spend on the model; it stores nothing of the answer. Reading it writes a line. */
  subscriptionOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<SubscriptionTab | null>
  /** What happened to one Athlete, newest first, with nothing that can hold health data; reading it writes a line. */
  timelineOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<TimelineTab | null>
  /**
   * Opens one Athlete's health data to this operator for 15 minutes and reads none of it; false, and no line, when there is no such Athlete.
   * Its audit line is what `healthDataOf` checks, so nothing can open without one.
   */
  openHealthData(
    operator: string,
    why: HealthWhy,
    athleteId: string
  ): Promise<boolean>
  /** The only method that reads health data: null unless this operator opened this Athlete's less than 15 minutes ago and has not closed it since. Each read writes a line, with the opening's reason and ticket. */
  healthDataOf(operator: string, athleteId: string): Promise<HealthData | null>
  /** Ends every opening of this Athlete's health data by this operator so far, in any tab, with a line of its own, or no line when none is open; true once nothing is. */
  closeHealthData(operator: string, athleteId: string): Promise<true>
  /**
   * Queues the job behind one check, waits a few seconds for it, and runs the checks again; null when there is no such Athlete.
   * The ask writes an audit line, and so does running the checks.
   */
  doAgain(
    operator: string,
    why: AuditWhy,
    athleteId: string,
    what: DoneAgain
  ): Promise<DidAgain | null>
  /**
   * Raises one Athlete's Spend Cap for the current month and runs the checks again; null when there is no such Athlete.
   * The ask writes an audit line, also when it is refused, and so does running the checks.
   */
  raiseSpendCap(
    operator: string,
    why: AuditWhy,
    athleteId: string,
    raise: SpendCapRaise
  ): Promise<RaisedSpendCap | null>
  /** The checks alone, as they stand now; reading them writes a line. */
  checksOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<AthleteChecks | null>
  /** One page of the Tickets in one state, the latest email first. It shows nothing anyone wrote, so it writes no line. */
  tickets(operator: string, filter: TicketFilter): Promise<TicketsPage>
  /** One Ticket with every email in it; opening it writes a line with its number. Null, and no line, when there is none. */
  ticket(operator: string, ticketNumber: number): Promise<Ticket | null>
  /** Closes a Ticket or opens it again, with a line, and answers its state after; pressed twice it changes nothing more. */
  moveTicket(
    operator: string,
    ticketNumber: number,
    to: TicketMove
  ): Promise<TicketState | null>
  /** Sends a reply under a line, once for each draft's ID, and answers what became of it; null when there is no such Ticket. Sent again, one that surely failed or gave no answer for a minute is tried again. */
  replyToTicket(
    operator: string,
    ticketNumber: number,
    draft: TicketReplyDraft
  ): Promise<TicketReplied | null>
  /** Emails an Athlete whose Connection is lost where to connect again, under a line. Their address is never in the answer. */
  emailToConnectAgain(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<ConnectAgain | null>
  /** Everyone's lines, which are what operators did, so reading them writes none. */
  auditLog(operator: string, filter: AuditFilter): Promise<AuditPage>
}
