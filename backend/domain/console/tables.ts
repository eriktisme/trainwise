import {
  bigint,
  boolean,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import type { AuditAction, AuditReason } from '@repo/contracts'

// Grants, policies and FORCE are in the migration ending in audit_lines_access, which drizzle-kit cannot write.
export const consoleSchema = pgSchema('console')

export const auditLines = consoleSchema
  .table(
    'audit_lines',
    {
      id: bigint('id', { mode: 'number' })
        .primaryKey()
        .generatedAlwaysAsIdentity(),
      operator: text('operator').notNull(),
      at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
      athleteId: uuid('athlete_id'),
      // Set by erasing the Athlete, whose random ID could not be told from a real one otherwise.
      erased: boolean('erased').notNull().default(false),
      action: text('action').$type<AuditAction>().notNull(),
      reason: text('reason').$type<AuditReason>().notNull(),
      ticketNumber: integer('ticket_number'),
    },
    (table) => [
      index('audit_lines_athlete').on(table.athleteId, table.id.desc()),
    ]
  )
  .enableRLS()
