import { sql } from 'drizzle-orm'
import {
  bigint,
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
  AUDIT_REASONS,
  type AuditAction,
  type AuditReason,
} from '@repo/contracts'

// Grants, policies and FORCE are in the migrations ending in audit_lines_access and console_health_access, which drizzle-kit cannot write.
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
      // The line that opens health data is what lets it be read, so it always names its ticket.
      check(
        'audit_lines_health_ticket',
        sql`${table.action} <> 'opened_health_data' or ${table.ticketNumber} is not null`
      ),
      check('audit_lines_ticket_number', sql`${table.ticketNumber} > 0`),
      check(
        'audit_lines_reason',
        sql`${table.reason} in (${sql.raw(AUDIT_REASONS.map((reason) => `'${reason}'`).join(', '))})`
      ),
    ]
  )
  .enableRLS()
