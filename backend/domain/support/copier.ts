import { and, eq, inArray, sql } from 'drizzle-orm'
import { QueryBuilder } from 'drizzle-orm/pg-core'

import { type CopiedTable, copied, type Copier } from '@/domain/db/copier'

import { ticketMessages, ticketReplies, tickets } from './tables'

/** What the Data Copy says beside the Tickets. */
export const SUPPORT_NOTE =
  'The emails you sent to support, and the replies to them. Emails from an address that was not confirmed, or that is not on your account now, are left out with their replies, because TrainWise cannot tell whose they are. You can ask for them at support@trainwise.dev.'

/*
 * Only trainwise_copy may read support email for the Athlete, so it is taken
 * for this one read and given back, with the addresses its policy asks for.
 */
const asCopy = (table: CopiedTable): CopiedTable => ({
  ...table,
  page: async (athlete, after, verified) => {
    await athlete.tx.execute(
      sql`select set_config('app.copying_addresses', ${verified.join('\n')}, true)`
    )
    await athlete.tx.execute(sql`set local role trainwise_copy`)
    const page = await table.page(athlete, after, verified)
    await athlete.tx.execute(sql`set local role none`)
    return page
  },
})

const query = new QueryBuilder()

/** The Athlete's Tickets with an email of theirs to show, those emails, and the replies sent to them. */
export const supportCopier: Copier = [
  copied(tickets, {
    whose: (athleteId) =>
      and(
        eq(tickets.athleteId, athleteId),
        inArray(
          tickets.number,
          query
            .select({ number: ticketMessages.ticketNumber })
            .from(ticketMessages)
        )
      ),
    leaveOut: [
      'sender',
      'confirmed',
      'automatic',
      'lastMailAt',
      'matchTriedAt',
    ],
  }),
  copied(ticketMessages, {
    whose: (athleteId) =>
      inArray(
        ticketMessages.ticketNumber,
        query
          .select({ number: tickets.number })
          .from(tickets)
          .where(eq(tickets.athleteId, athleteId))
      ),
    leaveOut: [
      'fingerprint',
      'messageId',
      'fromName',
      'confirmed',
      'automatic',
    ],
    atOnce: 25,
  }),
  // Its policy shows only a reply that was sent.
  copied(ticketReplies, {
    whose: () =>
      inArray(
        ticketReplies.answers,
        query.select({ id: ticketMessages.id }).from(ticketMessages)
      ),
    atOnce: 25,
  }),
].map(asCopy)
