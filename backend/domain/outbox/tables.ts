import { sql } from 'drizzle-orm'
import {
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

// Roles, grants, policies and FORCE are in 0010_outbox_access.sql, which drizzle-kit cannot write.
export const outboxSchema = pgSchema('outbox')

export const messages = outboxSchema
  .table(
    'messages',
    {
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      type: text('type').notNull(),
      payload: jsonb('payload').notNull(),
      createdAt: timestamp('created_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      relayedAt: timestamp('relayed_at', { withTimezone: true }),
      deadAt: timestamp('dead_at', { withTimezone: true }),
    },
    (table) => [
      index('messages_waiting')
        .on(table.id)
        .where(sql`${table.relayedAt} is null`),
      // whenRecorded looks for a later message of the same type for the same Athlete.
      index('messages_athlete_type')
        .on(table.athleteId, table.type, table.id)
        .where(sql`${table.deadAt} is null`),
    ]
  )
  .enableRLS()

export const handledMessages = outboxSchema
  .table('handled_messages', {
    messageId: uuid('message_id').primaryKey(),
    handledAt: timestamp('handled_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    duplicates: integer('duplicates').notNull().default(0),
  })
  .enableRLS()
