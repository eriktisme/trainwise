import { z } from 'zod'

export const TICKET_STATES = ['open', 'waiting', 'closed'] as const

/** `waiting` is on the Athlete, once an operator has replied. */
export type TicketState = (typeof TICKET_STATES)[number]

export const TicketNumber = z.number().int().positive().max(2_147_483_647)

export const TicketFilter = z.object({
  state: z.enum(TICKET_STATES),
  /** From 1. */
  page: z.number().int().positive().max(10_000).default(1),
})

export type TicketFilter = z.input<typeof TicketFilter>

/** A Ticket in the list, with nothing its sender wrote, their address included. */
export interface TicketSummary {
  readonly number: number
  readonly state: TicketState
  readonly openedAt: string
  readonly lastMailAt: string
  /** Whether its address is on an Athlete's account. */
  readonly matched: boolean
  /** Whether a machine wrote the email that opened it, such as an out-of-office reply. */
  readonly automatic: boolean
}

export interface TicketsPage {
  readonly tickets: readonly TicketSummary[]
  readonly more: boolean
}

/** One email of a Ticket, as plain text. */
export interface TicketMessage {
  readonly id: string
  readonly receivedAt: string
  /** Null when the email named no sender that could be read. */
  readonly fromAddress: string | null
  readonly fromName: string
  /** Whether the address's own domain confirmed the email, which says nothing about who wrote it. */
  readonly confirmed: boolean
  readonly automatic: boolean
  readonly subject: string
  readonly body: string
  /** Whether the text was longer than TrainWise keeps. */
  readonly cut: boolean
  /** How many files came with it, none of which TrainWise keeps. */
  readonly attachments: number
}

/** Why an email surely did not go out. */
export const EMAIL_FAILURES = [
  /** The domain is not set up for sending yet. */
  'not set up',
  'address refused',
  'too many',
  'refused',
] as const

export type EmailFailure = (typeof EMAIL_FAILURES)[number]

/** The most characters one reply may have. */
export const MOST_REPLY_TEXT = 10_000

/** A reply as the page sends it. */
export const TicketReplyDraft = z.object({
  /** Made by the page, so the same press sent twice is one reply. */
  id: z.uuid(),
  /** The email of the Ticket it answers, whose sender it goes to. */
  answers: z.uuid(),
  /** The newest email the page shows; nothing is sent when a newer one came in. */
  newest: z.uuid(),
  text: z.string().trim().min(1).max(MOST_REPLY_TEXT),
})

export type TicketReplyDraft = z.infer<typeof TicketReplyDraft>

/** What became of an email: `unsure` when nothing says whether it went out. */
export interface EmailOutcome {
  readonly outcome: 'sent' | 'failed' | 'unsure'
  readonly failure: EmailFailure | null
}

/** What became of asking for a reply to be sent. */
export type TicketReplied =
  | (EmailOutcome & {
      readonly state: TicketState
      /** Whether an email came in while it was being sent. */
      readonly newerEmail: boolean
    })
  /** One came in that the page does not show, so nothing was sent now. */
  | { readonly outcome: 'newer email' }
  /** The Ticket was deleted while the reply was being sent. */
  | { readonly outcome: 'deleted'; readonly email: EmailOutcome['outcome'] }

export interface TicketReply extends EmailOutcome {
  readonly id: string
  /** The email it answers. */
  readonly answers: string
  readonly writtenAt: string
  readonly to: string
  readonly body: string
}

export interface Ticket extends TicketSummary {
  readonly closedAt: string | null
  /** The Athlete whose account has the address: a hint, never proof of who wrote. */
  readonly athleteId: string | null
  /** Oldest first. */
  readonly messages: readonly TicketMessage[]
  /** Oldest first. */
  readonly replies: readonly TicketReply[]
}

/** Where an operator can move a Ticket by hand. */
export const TicketMove = z.enum(['open', 'closed'])

export type TicketMove = z.infer<typeof TicketMove>
