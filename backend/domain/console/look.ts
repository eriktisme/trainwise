import { AUDIT_ACTIONS, AuditWhy } from '@repo/contracts'
import { sql } from 'drizzle-orm'
import { z } from 'zod'

import type {
  ConsoleConnection,
  ConsoleScope,
  Transaction,
} from '@/domain/db/connection'

import { auditLines } from './tables'

const AuditEntry = AuditWhy.extend({
  /** The email Access verified. */
  operator: z.email(),
  action: z.enum(AUDIT_ACTIONS),
  /** Null for a search that found no one. */
  athleteId: z.uuid().nullable(),
})

export type AuditEntry = z.infer<typeof AuditEntry>

/**
 * Writes one line to the audit log, in the transaction of the look or action
 * it records, so neither happens without the other. An entry off the closed
 * lists is refused here, since a line can never be corrected.
 */
export const recordAudit = async (
  tx: Transaction,
  entry: AuditEntry
): Promise<void> => {
  const { operator, athleteId, action, reason, ticketNumber } =
    AuditEntry.parse(entry)
  // Only the columns the console may write; Drizzle's insert would name every column, even as default.
  await tx.execute(sql`
    insert into ${auditLines} (operator, athlete_id, action, reason, ticket_number)
    values (${operator}, ${athleteId}, ${action}, ${reason}, ${ticketNumber ?? null})
  `)
}

/** The longest any one query of a look may take, waiting for a lock included; each takes milliseconds. */
export const QUERY_TIMEOUT_MS = 1000

/** Stops any later query of this transaction that takes longer; until the transaction ends, so it never reaches the next one on a pooled connection. */
export const limitQueries = async (tx: Transaction): Promise<void> => {
  await tx.execute(
    sql`select set_config('statement_timeout', ${String(QUERY_TIMEOUT_MS)}, true)`
  )
}

/**
 * Looks at one Athlete and writes the line that says so, in one transaction;
 * null, and no line, when there is no such Athlete. The look shares the
 * User's lock, which an erasure waits for, so a query that stalls is stopped.
 */
export const lookAt = async <T>(
  connection: ConsoleConnection,
  entry: AuditEntry & { readonly athleteId: string },
  read: (scope: ConsoleScope) => Promise<T>
): Promise<T | null> => {
  // An operator may paste anything; Postgres would throw on what is no UUID.
  if (!z.uuid().safeParse(entry.athleteId).success) return null
  const seen = await connection.lookAt(
    { athleteId: entry.athleteId },
    async (scope) => {
      await recordAudit(scope.tx, entry)
      await limitQueries(scope.tx)
      return read(scope)
    }
  )
  return seen ?? null
}
