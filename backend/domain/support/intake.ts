import { sql } from 'drizzle-orm'
import { DatabaseError } from 'pg'

import type { SupportConnection, Transaction } from '@/domain/db/connection'
import type { ClerkLookup } from '@/domain/platform/clerk'

import type { Mail } from './mail'
import { ticketMessages, tickets } from './tables'

/** The most emails taken in an hour, from one address and from everyone; one more is put off, and its sender's mail server tries again. */
export const MOST_AN_HOUR = { fromOne: 20, fromEveryone: 300 } as const

/** The most emails one Ticket holds; the next opens a new one. */
export const MOST_MESSAGES = 100

/** How many addresses a night Clerk is asked about again. */
const MOST_MATCHED = 200

export type Taken =
  | {
      readonly outcome: 'opened' | 'joined'
      readonly ticketNumber: number
    }
  /** Delivered before, so nothing was stored. */
  | { readonly outcome: 'duplicate' }

/** Whose email it would be too many of, or null. */
export const floodOf = (
  connection: SupportConnection,
  sender: string | null
): Promise<'one address' | 'everyone' | null> =>
  connection.forSender({ address: sender, userId: null }, async (tx) => {
    const { rows } = await tx.execute<{ everyone: number; one: number }>(sql`
      select count(*)::int as everyone,
        count(*) filter (where ticket_number in (
          select number from ${tickets} where sender = ${sender}
        ))::int as one
      from ${ticketMessages} where received_at > now() - interval '1 hour'
    `)
    const { everyone = 0, one = 0 } = rows[0] ?? {}
    if (everyone >= MOST_AN_HOUR.fromEveryone) return 'everyone'
    return one >= MOST_AN_HOUR.fromOne ? 'one address' : null
  })

/*
 * The Ticket an email answers: one that holds an email it names, from the same
 * address or the same Athlete, and no less confirmed than the first in it.
 */
const ticketAnswered = async (
  tx: Transaction,
  { references, sender, confirmed }: Mail
): Promise<number | undefined> => {
  if (references.length === 0 || sender === null) return undefined
  const { rows } = await tx.execute<{ number: number }>(sql`
    select t.number from ${tickets} t
    where (t.sender = ${sender} or t.athlete_id = (select support.athlete_id()))
      and (${confirmed} or not t.confirmed)
      and exists (
        select from ${ticketMessages} m
        where m.ticket_number = t.number and m.message_id in ${references}
      )
      and (
        select count(*) from ${ticketMessages} m where m.ticket_number = t.number
      ) < ${MOST_MESSAGES}
    order by t.number desc limit 1
  `)
  return rows[0]?.number
}

const openedFor = async (
  tx: Transaction,
  { sender, confirmed, automatic }: Mail
): Promise<number> => {
  const { rows } = await tx.execute<{ number: number }>(sql`
    insert into ${tickets} (athlete_id, sender, confirmed, automatic)
    values ((select support.athlete_id()), ${sender}, ${confirmed}, ${automatic})
    returning number
  `)
  const number = rows[0]?.number
  if (number === undefined) throw new Error('No ticket was made.')
  return number
}

// An out-of-office reply says nothing to answer, so it opens nothing again.
const answeredAgain = (tx: Transaction, number: number, automatic: boolean) =>
  tx.execute(
    automatic
      ? sql`update ${tickets} set last_mail_at = now() where number = ${number}`
      : sql`update ${tickets} set last_mail_at = now(), state = 'open', closed_at = null where number = ${number}`
  )

const isDuplicate = (error: unknown): boolean =>
  error instanceof Error &&
  error.cause instanceof DatabaseError &&
  error.cause.code === '23505' &&
  error.cause.table === 'messages'

/** Stores one email, in the Ticket it answers or a new one, matched to the Athlete of `userId` when there is one. */
export const takeIn = async (
  connection: SupportConnection,
  mail: Mail,
  userId: string | null
): Promise<Taken> => {
  try {
    return await connection.forSender(
      { address: mail.sender, userId },
      async (tx) => {
        const answered = await ticketAnswered(tx, mail)
        const ticketNumber = answered ?? (await openedFor(tx, mail))
        // Only the columns this login may write; Drizzle's insert would name every column, even as default.
        await tx.execute(sql`
          insert into ${ticketMessages} (
            ticket_number, fingerprint, message_id, from_address, from_name,
            confirmed, automatic, subject, body, cut, attachments
          ) values (
            ${ticketNumber}, ${mail.fingerprint}, ${mail.messageId}, ${mail.sender}, ${mail.name},
            ${mail.confirmed}, ${mail.automatic}, ${mail.subject}, ${mail.body}, ${mail.cut}, ${mail.attachments}
          )
        `)
        if (answered === undefined) return { outcome: 'opened', ticketNumber }
        await answeredAgain(tx, answered, mail.automatic)
        return { outcome: 'joined', ticketNumber }
      }
    )
  } catch (error) {
    if (isDuplicate(error)) return { outcome: 'duplicate' }
    throw error
  }
}

/**
 * Asks again whose address each unmatched Ticket came from, the longest not
 * asked first, since its sender may have signed up later or Clerk not have
 * answered. It stops once Clerk gives no answer, and says how many addresses
 * now have an Athlete.
 */
export const matchAgain = async (
  connection: SupportConnection,
  userByEmail: (email: string) => Promise<ClerkLookup>
): Promise<number> => {
  const { rows } = await connection.forSender(
    { address: null, userId: null },
    (tx) =>
      tx.execute<{ sender: string }>(sql`
        select sender from ${tickets}
        where athlete_id is null and sender is not null
        group by sender order by min(match_tried_at) nulls first
        limit ${MOST_MATCHED}
      `)
  )
  let matched = 0
  for (const { sender } of rows) {
    const user = await userByEmail(sender)
    if (user.outcome === 'unavailable' || user.outcome === 'refused') break
    const userId = user.outcome === 'found' ? user.userId : null
    const found = await connection.forSender(
      { address: sender, userId },
      (tx) =>
        tx.execute<{ athlete_id: string | null }>(sql`
          update ${tickets}
          set athlete_id = (select support.athlete_id()), match_tried_at = now()
          where sender = ${sender} and athlete_id is null
          returning athlete_id
        `)
    )
    if (found.rows.some((ticket) => ticket.athlete_id !== null)) matched += 1
  }
  return matched
}
