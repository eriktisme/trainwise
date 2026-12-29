import {
  type EmailFailure,
  type TicketReply,
  TicketReplyDraft,
  type TicketState,
} from '@repo/contracts'
import { and, asc, eq, lt, lte, or, sql } from 'drizzle-orm'

import { limitQueries, recordAudit } from '@/domain/console'
import type { TicketsConnection, Transaction } from '@/domain/db/connection'
import type { OutgoingEmail, Sending } from '@/domain/platform/email'

import { sendings, ticketMessages, ticketReplies, tickets } from './tables'

/** How long nobody may send a reply again whose sending gave no answer; it takes seconds. */
const STILL_SENDING = sql`now() - interval '1 minute'`

// The most Cloudflare takes in one header.
const MOST_REFERENCES_BYTES = 2048

const REPLY = {
  id: ticketReplies.id,
  answers: ticketReplies.answers,
  writtenAt: ticketReplies.writtenAt,
  to: ticketMessages.fromAddress,
  body: ticketReplies.body,
  state: sendings.state,
  failure: sendings.failure,
}

/** The Ticket's replies, oldest first, in a transaction that wrote its audit line. */
export const repliesOf = async (
  tx: Transaction,
  number: number
): Promise<TicketReply[]> => {
  const rows = await tx
    .select(REPLY)
    .from(ticketReplies)
    .innerJoin(sendings, eq(sendings.replyId, ticketReplies.id))
    .innerJoin(ticketMessages, eq(ticketMessages.id, ticketReplies.answers))
    .where(eq(ticketReplies.ticketNumber, number))
    .orderBy(asc(ticketReplies.writtenAt))
  return rows.map(({ state, failure, writtenAt, to, ...reply }) => ({
    ...reply,
    to: to ?? '',
    writtenAt: writtenAt.toISOString(),
    // One still being sent looks the same as one whose answer was lost.
    outcome: state === 'sending' ? 'unsure' : state,
    failure,
  }))
}

/** Thrown to take the audit line back, when another press got there first. */
class NothingToSend extends Error {
  override readonly name = 'NothingToSend'
}

const subjectOf = (subject: string): string =>
  subject === ''
    ? 'Your question to TrainWise'
    : `Re: ${subject.replace(/^(?:re:\s*)+/i, '')}`

/** Names what the reply answers and the thread before it, as far as fits, the nearest last. */
const threadOf = async (
  tx: Transaction,
  number: number,
  answers: string | null
): Promise<Record<string, string>> => {
  if (answers === null) return {}
  const { rows } = await tx.execute<{ id: string }>(sql`
    select id from (
      select message_id as id, received_at as at from ${ticketMessages}
      where ticket_number = ${number}
      union all
      select message_id, sent_at from ${sendings} where ticket_number = ${number}
    ) thread
    where id is not null and id <> ${answers} order by at desc
  `)
  let references = answers
  for (const { id } of rows) {
    if (references.length + id.length + 1 > MOST_REFERENCES_BYTES) break
    references = `${id} ${references}`
  }
  return { 'In-Reply-To': answers, References: references }
}

/** Writes the line and the reply, and answers the email to send; null when this press has nothing to send. */
const claim = async (
  connection: TicketsConnection,
  operator: string,
  number: number,
  draft: TicketReplyDraft
): Promise<OutgoingEmail | 'no ticket' | null> => {
  try {
    return await connection.transaction(async (tx) => {
      await limitQueries(tx)
      const [ticket] = await tx
        .select({ athleteId: tickets.athleteId })
        .from(tickets)
        .where(eq(tickets.number, number))
      if (ticket === undefined) return 'no ticket'
      await recordAudit(tx, {
        operator,
        action: 'replied_to_ticket',
        reason: 'answering_ticket',
        ticketNumber: number,
        athleteId: ticket.athleteId,
      })
      const [answered] = await tx
        .select({
          to: ticketMessages.fromAddress,
          subject: ticketMessages.subject,
          messageId: ticketMessages.messageId,
        })
        .from(ticketMessages)
        .where(
          and(
            eq(ticketMessages.id, draft.answers),
            eq(ticketMessages.ticketNumber, number)
          )
        )
      if (answered === undefined || answered.to === null)
        throw new NothingToSend()
      // Only the columns this login may write; Drizzle's insert would name every column, even as default.
      const written = await tx.execute<{ id: string }>(sql`
        insert into ${ticketReplies} (id, ticket_number, answers, body)
        values (${draft.id}, ${number}, ${draft.answers}, ${draft.text})
        on conflict do nothing returning id
      `)
      if (written.rows.length === 1)
        await tx.execute(
          sql`insert into ${sendings} (reply_id, ticket_number) values (${draft.id}, ${number})`
        )
      else {
        const { rowCount } = await tx
          .update(sendings)
          .set({ state: 'sending', failure: null, triedAt: sql`now()` })
          .where(
            and(
              eq(sendings.replyId, draft.id),
              eq(sendings.ticketNumber, number),
              or(
                eq(sendings.state, 'failed'),
                and(
                  eq(sendings.state, 'sending'),
                  lt(sendings.triedAt, STILL_SENDING)
                )
              )
            )
          )
        if (rowCount !== 1) throw new NothingToSend()
      }
      const [reply] = await tx
        .select({ body: ticketReplies.body })
        .from(ticketReplies)
        .where(eq(ticketReplies.id, draft.id))
      return {
        to: answered.to,
        subject: subjectOf(answered.subject),
        text: reply?.body ?? draft.text,
        headers: await threadOf(tx, number, answered.messageId),
      }
    })
  } catch (error) {
    if (error instanceof NothingToSend) return null
    throw error
  }
}

// A sent reply leaves the Ticket waiting on the Athlete, unless they wrote again meanwhile.
const settle = (
  connection: TicketsConnection,
  number: number,
  replyId: string,
  sending: Sending
): Promise<void> =>
  connection.transaction(async (tx) => {
    if (sending.outcome === 'unsure') return
    if (sending.outcome === 'failed') {
      await tx
        .update(sendings)
        .set({ state: 'failed', failure: sending.why })
        .where(eq(sendings.replyId, replyId))
      return
    }
    const id = sending.messageId.replace(/^<?(.*?)>?$/, '<$1>')
    const [sent] = await tx
      .update(sendings)
      .set({ state: 'sent', failure: null, messageId: id, sentAt: sql`now()` })
      .where(eq(sendings.replyId, replyId))
      .returning({ triedAt: sendings.triedAt })
    if (sent === undefined) return
    await tx
      .update(tickets)
      .set({ state: 'waiting', closedAt: null })
      .where(
        and(eq(tickets.number, number), lte(tickets.lastMailAt, sent.triedAt))
      )
  })

export type Replied = {
  readonly outcome: 'sent' | 'failed' | 'unsure'
  readonly failure: EmailFailure | null
  readonly state: TicketState
}

/**
 * Sends one reply, whose ID the page made, so pressed twice it goes out once.
 * It is stored before it is sent, so its text is never lost. Null when there
 * is no such Ticket.
 */
export const replyToTicket = async (
  connection: TicketsConnection,
  operator: string,
  number: number,
  unchecked: TicketReplyDraft,
  send: (email: OutgoingEmail) => Promise<Sending>
): Promise<Replied | null> => {
  const draft = TicketReplyDraft.parse(unchecked)
  const email = await claim(connection, operator, number, draft)
  if (email === 'no ticket') return null
  if (email !== null)
    await settle(connection, number, draft.id, await send(email))
  return connection.transaction(async (tx) => {
    const [now] = await tx
      .select({
        state: tickets.state,
        sending: sendings.state,
        failure: sendings.failure,
      })
      .from(tickets)
      .innerJoin(sendings, eq(sendings.ticketNumber, tickets.number))
      .where(and(eq(tickets.number, number), eq(sendings.replyId, draft.id)))
    return now === undefined
      ? null
      : {
          outcome: now.sending === 'sending' ? 'unsure' : now.sending,
          failure: now.failure,
          state: now.state,
        }
  })
}
