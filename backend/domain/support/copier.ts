import { and, eq, inArray, sql } from 'drizzle-orm'
import { QueryBuilder } from 'drizzle-orm/pg-core'

import { asCopyRole, copied, type Copier } from '@/domain/db/copier'

import { sendings, ticketMessages, ticketReplies, tickets } from './tables'

/** What the Data Copy says beside the Tickets. */
export const SUPPORT_NOTE =
  'The emails you sent to support, and the replies to them. Left out, with their replies, are emails from an address that was not confirmed, or that is not on your account now, because TrainWise cannot tell whose they are, and emails TrainWise has not linked to your account yet. A reply that could not be sent is left out too. You can ask for the emails at support@trainwise.dev.'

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
  // Its policy hides a reply that surely never went out.
  copied(ticketReplies, {
    whose: () =>
      inArray(
        ticketReplies.answers,
        query.select({ id: ticketMessages.id }).from(ticketMessages)
      ),
    also: {
      note: sql`case when exists (select from ${sendings} where ${sendings.replyId} = ${ticketReplies.id} and ${sendings.state} = 'sent') then null else 'This reply may not have arrived.' end`,
    },
    atOnce: 25,
  }),
].map(asCopyRole)
