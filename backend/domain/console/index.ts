import { randomUUID } from 'node:crypto'

import {
  AUDIT_ACTIONS,
  type AuditFilter,
  type AuditLine,
  type AuditPage,
  type AuditTab,
  AuditWhy,
  type ConsoleAthlete,
  type ConsoleSearch,
} from '@repo/contracts'
import { and, desc, eq, gte, lt, type SQL, sql } from 'drizzle-orm'
import { z } from 'zod'

import { currentAthlete } from '@/domain/contexts/athletes'
import type {
  AthleteScope,
  ConsoleConnection,
  ConsoleScope,
  Transaction,
} from '@/domain/db/connection'
import { isoInstant } from '@/domain/platform/time-zone'

import { searchAthlete, type SearchPorts } from './search'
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

const PAGE = 50

const startOf = (day: string): Date => new Date(`${day}T00:00:00Z`)

const dayAfter = (day: string): Date =>
  new Date(startOf(day).getTime() + 86_400_000)

const newestFirst = async (
  tx: Transaction,
  where: SQL | undefined
): Promise<AuditTab> => {
  const rows = await tx
    .select()
    .from(auditLines)
    .where(where)
    .orderBy(desc(auditLines.id))
    .limit(PAGE + 1)
  const lines = rows
    .slice(0, PAGE)
    .map((row): AuditLine => ({ ...row, at: row.at.toISOString() }))
  return {
    lines,
    older: rows.length > PAGE ? (lines.at(-1)?.id ?? null) : null,
  }
}

/** One page of everyone's lines, newest first. */
export const auditLog = async (
  tx: Transaction,
  { operator, action, from, until, before }: AuditFilter
): Promise<AuditPage> => {
  const operators = await tx
    .selectDistinct({ operator: auditLines.operator })
    .from(auditLines)
    .orderBy(auditLines.operator)
  const page = await newestFirst(
    tx,
    and(
      operator === undefined ? undefined : eq(auditLines.operator, operator),
      action === undefined ? undefined : eq(auditLines.action, action),
      from === undefined ? undefined : gte(auditLines.at, startOf(from)),
      until === undefined ? undefined : lt(auditLines.at, dayAfter(until)),
      before === undefined ? undefined : lt(auditLines.id, before)
    )
  )
  return { ...page, operators: operators.map((row) => row.operator) }
}

/** Looks at one Athlete and writes the line that says so, in one transaction; null, and no line, when there is no such Athlete. */
const lookAt = async <T>(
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
      return read(scope)
    }
  )
  return seen ?? null
}

const consoleAthlete = async (scope: ConsoleScope): Promise<ConsoleAthlete> => {
  const athlete = await currentAthlete(scope)
  return {
    id: athlete.id,
    signedUpAt: isoInstant(athlete.createdAt),
    synthetic: athlete.synthetic,
  }
}

/** Finds the one Athlete the operator named in full. The line holds the Athlete found, never what was typed. */
export const search = (
  connection: ConsoleConnection,
  userByEmail: SearchPorts['userByEmail'],
  operator: string,
  why: AuditWhy,
  typed: string
): Promise<ConsoleSearch> => {
  const line = { ...why, operator, action: 'searched' } as const
  return searchAthlete(
    {
      userByEmail,
      look: (who) =>
        connection.lookAt(who, async (scope) => {
          await recordAudit(scope.tx, { ...line, athleteId: scope.athleteId })
          return consoleAthlete(scope)
        }),
      foundNoOne: () =>
        connection.withoutAthlete((tx) =>
          recordAudit(tx, { ...line, athleteId: null })
        ),
    },
    typed
  )
}

/** Opens an Athlete's page. */
export const openAthlete = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string
): Promise<ConsoleAthlete | null> =>
  lookAt(
    connection,
    { ...why, operator, action: 'opened_athlete', athleteId },
    consoleAthlete
  )

/** Opens the Audit tab of an Athlete's page: one page of the lines about them, newest first, with this look's own. */
export const openAuditTab = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  before?: number
): Promise<AuditTab | null> =>
  lookAt(
    connection,
    { ...why, operator, action: 'opened_audit_tab', athleteId },
    ({ tx }) =>
      newestFirst(
        tx,
        and(
          eq(auditLines.athleteId, athleteId),
          before === undefined ? undefined : lt(auditLines.id, before)
        )
      )
  )

/**
 * Moves every line about the Athlete being erased to one random ID, so what
 * the operators did stays on record and points to no one. Runs as
 * trainwise_erasure, before the Athlete's own row goes.
 */
export const eraseFromAudit = async ({ tx }: AthleteScope): Promise<void> => {
  // No WHERE: Postgres would also hold the random ID to a policy for reading, so the update policy alone keeps this to the Athlete's lines.
  await tx.update(auditLines).set({ athleteId: randomUUID(), erased: true })
}
