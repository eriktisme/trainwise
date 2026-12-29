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

import {
  EMAIL_FAILURES,
  type EmailFailure,
  TICKET_STATES,
  type TicketState,
} from '@repo/contracts'

import { athletes } from '@/domain/contexts/athletes/adapters/tables'

// Roles, grants, policies and FORCE are in the support_access and support_replies_access migrations, which drizzle-kit cannot write.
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

/** What an operator answered, kept as written. */
export const ticketReplies = supportSchema
  .table(
    'replies',
    {
      // Made by the page, so the same press sent twice is one reply.
      id: uuid('id').primaryKey(),
      ticketNumber: integer('ticket_number')
        .notNull()
        .references(() => tickets.number, { onDelete: 'cascade' }),
      // The email it answers, whose sender it goes to.
      answers: uuid('answers')
        .notNull()
        .references(() => ticketMessages.id, { onDelete: 'cascade' }),
      writtenAt: timestamp('written_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      body: text('body').notNull(),
    },
    (table) => [
      index('replies_ticket').on(table.ticketNumber),
      index('replies_answers').on(table.answers),
    ]
  )
  .enableRLS()

/** What became of each reply, apart from its text, so noting that reads none. */
export const sendings = supportSchema
  .table(
    'sendings',
    {
      replyId: uuid('reply_id')
        .primaryKey()
        .references(() => ticketReplies.id, { onDelete: 'cascade' }),
      ticketNumber: integer('ticket_number')
        .notNull()
        .references(() => tickets.number, { onDelete: 'cascade' }),
      // Left at sending when nothing said whether it went out.
      state: text('state')
        .$type<'sending' | 'sent' | 'failed'>()
        .notNull()
        .default('sending'),
      triedAt: timestamp('tried_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      failure: text('failure').$type<EmailFailure>(),
      // The Message-ID Cloudflare gave it, which the Athlete's answer names.
      messageId: text('message_id'),
      sentAt: timestamp('sent_at', { withTimezone: true }),
    },
    (table) => [
      index('sendings_ticket').on(table.ticketNumber),
      check(
        'sendings_state',
        sql`${table.state} in ('sending', 'sent', 'failed') and (${table.state} = 'failed') = (${table.failure} is not null) and (${table.state} = 'sent') = (${table.sentAt} is not null)`
      ),
      check(
        'sendings_failure',
        sql`${table.failure} in (${sql.raw(EMAIL_FAILURES.map((failure) => `'${failure}'`).join(', '))})`
      ),
    ]
  )
  .enableRLS()
