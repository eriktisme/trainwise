import { randomUUID } from 'node:crypto'

import type {
  AthleteChecks,
  AthletePage,
  AuditFilter,
  AuditLine,
  AuditPage,
  AuditTab,
  AuditWhy,
  ConsoleAthlete,
  ConsoleSearch,
} from '@repo/contracts'
import { and, desc, eq, gte, lt, type SQL } from 'drizzle-orm'

import { currentAthlete } from '@/domain/contexts/athletes'
import type {
  AthleteScope,
  ConsoleConnection,
  ConsoleScope,
  Transaction,
} from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'
import { isoInstant } from '@/domain/platform/time-zone'

import { type CheckFailed, checksOf } from './checks'
import { lookAt, recordAudit } from './look'
import { searchAthlete, type SearchPorts } from './search'
import { auditLines } from './tables'

export { CONSOLE_NOTE, consoleCopier } from './copier'
export type { CheckFailed } from './checks'
export { openDeliveryTab } from './delivery'
export { askToConnectAgain, connectAgainEmail } from './connect-again'
export { askAgain } from './do-again'
export { closeHealthData, openHealthData, readHealthData } from './health'
export { type AuditEntry, limitQueries, recordAudit } from './look'
export { raiseSpendCap } from './raise-spend-cap'
export { openSeasonPlanTab } from './plan'
export { type AskRevenueCat, openSubscriptionTab } from './subscription'
export { openTimelineTab } from './timeline'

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
  { userByEmail, isTicket }: Pick<SearchPorts, 'userByEmail' | 'isTicket'>,
  operator: string,
  why: AuditWhy,
  typed: string
): Promise<ConsoleSearch> => {
  const line = { ...why, operator, action: 'searched' } as const
  return searchAthlete(
    {
      userByEmail,
      isTicket,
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

/** Opens an Athlete's page, its checks included, all under one line. A check that breaks is reported through `checkFailed`. */
export const openAthlete = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  launch: LaunchSettings,
  checkFailed: CheckFailed
): Promise<AthletePage | null> =>
  lookAt(
    connection,
    { ...why, operator, action: 'opened_athlete', athleteId },
    async (scope) => ({
      athlete: await consoleAthlete(scope),
      checks: await checksOf(scope, new Date(), launch, checkFailed),
    })
  )

/** Runs an Athlete's checks again, on a page already open. */
export const runChecksAgain = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  launch: LaunchSettings,
  checkFailed: CheckFailed
): Promise<AthleteChecks | null> =>
  lookAt(
    connection,
    { ...why, operator, action: 'ran_checks_again', athleteId },
    (scope) => checksOf(scope, new Date(), launch, checkFailed)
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
