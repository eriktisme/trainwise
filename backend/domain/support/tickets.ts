import {
  type Ticket,
  TicketFilter,
  type TicketMove,
  type TicketsPage,
  type TicketState,
  type TicketSummary,
} from '@repo/contracts'
import { asc, desc, eq, sql } from 'drizzle-orm'

import { limitQueries, recordAudit } from '@/domain/console'
import type { TicketsConnection, Transaction } from '@/domain/db/connection'

import { repliesOf } from './replies'
import { ticketMessages, tickets } from './tables'

const PAGE = 50

// The columns the console's login may read, which its grants list.
const LISTED = {
  number: tickets.number,
  state: tickets.state,
  openedAt: tickets.openedAt,
  lastMailAt: tickets.lastMailAt,
  closedAt: tickets.closedAt,
  athleteId: tickets.athleteId,
  automatic: tickets.automatic,
}

const summaryOf = (
  row: Pick<
    typeof tickets.$inferSelect,
    'number' | 'state' | 'openedAt' | 'lastMailAt' | 'athleteId' | 'automatic'
  >
): TicketSummary => ({
  number: row.number,
  state: row.state,
  openedAt: row.openedAt.toISOString(),
  lastMailAt: row.lastMailAt.toISOString(),
  matched: row.athleteId !== null,
  automatic: row.automatic,
})

/** One page of the Tickets in one state, the latest email first. */
export const listTickets = (
  connection: TicketsConnection,
  filter: TicketFilter
): Promise<TicketsPage> =>
  connection.transaction(async (tx) => {
    await limitQueries(tx)
    const { state, page } = TicketFilter.parse(filter)
    const rows = await tx
      .select(LISTED)
      .from(tickets)
      .where(eq(tickets.state, state))
      .orderBy(desc(tickets.lastMailAt), desc(tickets.number))
      .offset((page - 1) * PAGE)
      .limit(PAGE + 1)
    return {
      tickets: rows.slice(0, PAGE).map(summaryOf),
      more: rows.length > PAGE,
    }
  })

export const isTicket = (
  connection: TicketsConnection,
  number: number
): Promise<boolean> =>
  connection.transaction(async (tx) => {
    const rows = await tx
      .select({ number: tickets.number })
      .from(tickets)
      .where(eq(tickets.number, number))
    return rows.length > 0
  })

class TicketGone extends Error {
  override name = 'TicketGone'
}

/*
 * Writes the line, which is what lets this transaction read or change the
 * Ticket, then holds the Ticket until it ends, so an erasure waits and moves
 * the line after. Null, and no line, when there is none, or it was just erased.
 */
const withTicket = async <T>(
  connection: TicketsConnection,
  operator: string,
  number: number,
  action: 'opened_ticket' | 'closed_ticket' | 'reopened_ticket',
  work: (
    tx: Transaction,
    ticket: Pick<typeof tickets.$inferSelect, keyof typeof LISTED>
  ) => Promise<T>
): Promise<T | null> => {
  try {
    return await connection.transaction(async (tx) => {
      await limitQueries(tx)
      const [named] = await tx
        .select({ athleteId: tickets.athleteId })
        .from(tickets)
        .where(eq(tickets.number, number))
      if (named === undefined) return null
      await recordAudit(tx, {
        operator,
        action,
        reason: 'answering_ticket',
        ticketNumber: number,
        athleteId: named.athleteId,
      })
      const [ticket] = await tx
        .select(LISTED)
        .from(tickets)
        .where(eq(tickets.number, number))
        .for('share')
      if (ticket === undefined) throw new TicketGone()
      return work(tx, ticket)
    })
  } catch (error) {
    if (error instanceof TicketGone) return null
    throw error
  }
}

/** Opens one Ticket with every email in it, under one audit line. */
export const openTicket = (
  connection: TicketsConnection,
  operator: string,
  number: number
): Promise<Ticket | null> =>
  withTicket(
    connection,
    operator,
    number,
    'opened_ticket',
    async (tx, ticket) => {
      const rows = await tx
        .select({
          id: ticketMessages.id,
          receivedAt: ticketMessages.receivedAt,
          fromAddress: ticketMessages.fromAddress,
          fromName: ticketMessages.fromName,
          confirmed: ticketMessages.confirmed,
          automatic: ticketMessages.automatic,
          subject: ticketMessages.subject,
          body: ticketMessages.body,
          cut: ticketMessages.cut,
          attachments: ticketMessages.attachments,
        })
        .from(ticketMessages)
        .where(eq(ticketMessages.ticketNumber, number))
        .orderBy(asc(ticketMessages.receivedAt))
      return {
        ...summaryOf(ticket),
        closedAt: ticket.closedAt?.toISOString() ?? null,
        athleteId: ticket.athleteId,
        messages: rows.map((row) => ({
          ...row,
          receivedAt: row.receivedAt.toISOString(),
        })),
        replies: await repliesOf(tx, number),
      }
    }
  )

/** Closes a Ticket or opens it again, and answers its state after. Closing a closed one keeps when it was closed. */
export const moveTicket = (
  connection: TicketsConnection,
  operator: string,
  number: number,
  to: TicketMove
): Promise<TicketState | null> =>
  withTicket(
    connection,
    operator,
    number,
    to === 'closed' ? 'closed_ticket' : 'reopened_ticket',
    async (tx, ticket) => {
      if (ticket.state === to) return ticket.state
      await tx
        .update(tickets)
        .set({ state: to, closedAt: to === 'closed' ? sql`now()` : null })
        .where(eq(tickets.number, number))
      return to
    }
  )
