import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import { TICKET_STATES, type TicketState } from '@repo/contracts'

import { athletes } from '@/domain/contexts/athletes/adapters/tables'

// Roles, grants, policies and FORCE are in the support_access migration, which drizzle-kit cannot write.
export const supportSchema = pgSchema('support')

export const tickets = supportSchema
  .table(
    'tickets',
    {
      number: integer('number').primaryKey().generatedAlwaysAsIdentity(),
      // Whose account has the sender's address: a hint, never proof of who wrote.
      athleteId: uuid('athlete_id').references(() => athletes.id),
      // In lower case; null when the email named none that could be read.
      sender: text('sender'),
      // Whether the sender's domain confirmed the first email, which every later one must then match.
      confirmed: boolean('confirmed').notNull(),
      automatic: boolean('automatic').notNull(),
      state: text('state').$type<TicketState>().notNull().default('open'),
      openedAt: timestamp('opened_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      lastMailAt: timestamp('last_mail_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      closedAt: timestamp('closed_at', { withTimezone: true }),
      matchTriedAt: timestamp('match_tried_at', { withTimezone: true }),
    },
    (table) => [
      index('tickets_state').on(table.state, table.lastMailAt.desc()),
      index('tickets_athlete').on(table.athleteId),
      index('tickets_sender').on(table.sender),
      check(
        'tickets_state',
        sql`${table.state} in (${sql.raw(TICKET_STATES.map((state) => `'${state}'`).join(', '))})`
      ),
      check(
        'tickets_closed',
        sql`(${table.state} = 'closed') = (${table.closedAt} is not null)`
      ),
    ]
  )
  .enableRLS()

/** A row per hour in which more email came than is taken, so that hour is reported once. */
export const fullHours = supportSchema
  .table('full_hours', {
    hour: timestamp('hour', { withTimezone: true })
      .primaryKey()
      .default(sql`date_trunc('hour', now())`),
  })
  .enableRLS()

export const ticketMessages = supportSchema
  .table(
    'messages',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      ticketNumber: integer('ticket_number')
        .notNull()
        .references(() => tickets.number, { onDelete: 'cascade' }),
      // The same email delivered twice has the same one, so it is kept once.
      fingerprint: text('fingerprint').notNull().unique(),
      // The email's own Message-ID, which a reply names.
      messageId: text('message_id'),
      receivedAt: timestamp('received_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      fromAddress: text('from_address'),
      fromName: text('from_name').notNull(),
      confirmed: boolean('confirmed').notNull(),
      automatic: boolean('automatic').notNull(),
      subject: text('subject').notNull(),
      body: text('body').notNull(),
      cut: boolean('cut').notNull(),
      attachments: integer('attachments').notNull(),
    },
    (table) => [
      index('messages_ticket').on(table.ticketNumber, table.receivedAt),
      index('messages_message_id').on(table.messageId),
      index('messages_received').on(table.receivedAt),
    ]
  )
  .enableRLS()
