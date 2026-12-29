import {
  type TicketReplied,
  type TicketReply,
  TicketReplyDraft,
} from '@repo/contracts'
import { and, asc, eq, lt, ne, or, sql } from 'drizzle-orm'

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

/** Thrown to take the line and the reply back, when an email came in the operator has not seen. */
class NewerEmail extends Error {
  override readonly name = 'NewerEmail'
}

interface Claimed {
  readonly email: OutgoingEmail
  /** Whether the reply answers the Athlete's last word. */
  readonly answersNewest: boolean
  /** When the Ticket's newest email came in, as Postgres writes it, since a Date would round it. */
  readonly lastMailAt: string
}

// An out-of-office reply is no new word from the Athlete.
const hasNewerThan = async (
  tx: Transaction,
  number: number,
  message: string
): Promise<boolean> => {
  const { rows } = await tx.execute<{ id: string }>(sql`
    select id from ${ticketMessages}
    where ticket_number = ${number} and not automatic and received_at > (
      select received_at from ${ticketMessages} where id = ${message}
    ) limit 1
  `)
  return rows.length > 0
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

/** Writes the line and the reply, and answers the email to send, or why this press sends nothing. */
const claim = async (
  connection: TicketsConnection,
  operator: string,
  number: number,
  draft: TicketReplyDraft
): Promise<Claimed | 'no ticket' | 'newer email' | 'nothing to send'> => {
  try {
    return await connection.transaction(async (tx) => {
      await limitQueries(tx)
      const [ticket] = await tx
        .select({
          athleteId: tickets.athleteId,
          lastMailAt: sql<string>`${tickets.lastMailAt}::text`,
        })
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
      if (await hasNewerThan(tx, number, draft.newest)) throw new NewerEmail()
      const [reply] = await tx
        .select({ body: ticketReplies.body })
        .from(ticketReplies)
        .where(eq(ticketReplies.id, draft.id))
      return {
        email: {
          to: answered.to,
          subject: subjectOf(answered.subject),
          text: reply?.body ?? draft.text,
          headers: await threadOf(tx, number, answered.messageId),
        },
        answersNewest: !(await hasNewerThan(tx, number, draft.answers)),
        lastMailAt: ticket.lastMailAt,
      }
    })
  } catch (error) {
    if (error instanceof NothingToSend) return 'nothing to send'
    if (error instanceof NewerEmail) return 'newer email'
    throw error
  }
}

/**
 * Notes what became of a reply, and answers whether an email came in meanwhile.
 * A sent one leaves the Ticket waiting on the Athlete, unless they wrote again
 * or the operator closed it.
 */
const settle = (
  connection: TicketsConnection,
  number: number,
  replyId: string,
  sending: Sending,
  { answersNewest, lastMailAt }: Claimed
): Promise<boolean> =>
  connection.transaction(async (tx) => {
    if (sending.outcome === 'failed')
      await tx
        .update(sendings)
        .set({ state: 'failed', failure: sending.why })
        .where(eq(sendings.replyId, replyId))
    if (sending.outcome === 'sent')
      await tx
        .update(sendings)
        .set({
          state: 'sent',
          failure: null,
          messageId: sending.messageId.replace(/^<?(.*?)>?$/, '<$1>'),
          sentAt: sql`now()`,
        })
        .where(eq(sendings.replyId, replyId))
    const unchanged = sql`${tickets.lastMailAt} = ${lastMailAt}::timestamptz`
    if (sending.outcome === 'sent' && answersNewest)
      await tx
        .update(tickets)
        .set({ state: 'waiting' })
        .where(
          and(
            eq(tickets.number, number),
            ne(tickets.state, 'closed'),
            unchanged
          )
        )
    const newer = await tx
      .select({ number: tickets.number })
      .from(tickets)
      .where(and(eq(tickets.number, number), sql`not ${unchanged}`))
    return newer.length > 0
  })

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
): Promise<TicketReplied | null> => {
  const draft = TicketReplyDraft.parse(unchecked)
  const claimed = await claim(connection, operator, number, draft)
  if (claimed === 'no ticket') return null
  if (claimed === 'newer email') return { outcome: claimed }
  const sending =
    claimed === 'nothing to send' ? null : await send(claimed.email)
  const newerEmail =
    claimed !== 'nothing to send' &&
    sending !== null &&
    (await settle(connection, number, draft.id, sending, claimed))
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
      ? { outcome: 'deleted', email: sending?.outcome ?? 'unsure' }
      : {
          outcome: now.sending === 'sending' ? 'unsure' : now.sending,
          failure: now.failure,
          state: now.state,
          newerEmail,
        }
  })
}
