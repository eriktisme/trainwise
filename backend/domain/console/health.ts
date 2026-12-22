import {
  type ConsoleReason,
  type ConsoleReasoned,
  type HealthData,
  HealthWhy,
} from '@repo/contracts'
import { sql } from 'drizzle-orm'
import { z } from 'zod'

import { medicalInterruptionsOf, timeZoneOf } from '@/domain/contexts/athletes'
import {
  proposalReasonsOf,
  type Reasoned,
  versionTradeOffsOf,
  weekOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { trainingLoadDoneBetween } from '@/domain/contexts/training'
import { checkInsAskedOf, readinessJudgedOf } from '@/domain/contexts/wellness'
import type {
  ConsoleConnection,
  ConsoleScope,
  HealthConnection,
} from '@/domain/db/connection'
import {
  addDays,
  PROPOSAL_REASONS,
  READINESS_REASONS,
  TRADE_OFF_REASONS,
} from '@/domain/engine'
import { dayIn, isoInstant, recordedZone } from '@/domain/platform/time-zone'

import { bounded, MOST_ROWS } from './bounded'
import { limitQueries, lookAt, recordAudit } from './look'
import { auditLines } from './tables'

/**
 * Opens an Athlete's health data to one operator, by writing the audit line
 * the database then lets it be read for. Runs as trainwise_console, which can
 * read none of it; false, and no line, when there is no such Athlete.
 */
export const openHealthData = async (
  connection: ConsoleConnection,
  operator: string,
  why: HealthWhy,
  athleteId: string
): Promise<boolean> =>
  (await lookAt(
    connection,
    {
      ...HealthWhy.parse(why),
      operator,
      action: 'opened_health_data',
      athleteId,
    },
    async () => true
  )) ?? false

const MEANINGS: Readonly<
  Partial<Record<string, { readonly params: readonly string[] }>>
> = { ...PROPOSAL_REASONS, ...READINESS_REASONS, ...TRADE_OFF_REASONS }

const isId = (value: unknown) => z.uuid().safeParse(value).success

// Only the values the engine's own tables name, so nothing a later code carries, such as a title the Athlete typed, slips through.
const reasonOf = ({
  code,
  params,
}: Reasoned['reasons'][number]): ConsoleReason => ({
  code,
  params: Object.fromEntries(
    (MEANINGS[code]?.params ?? []).flatMap((name) => {
      const value = params[name]
      return value === undefined || isId(value) ? [] : [[name, value]]
    })
  ),
})

const reasonedOf = ({ draftedAt, reasons }: Reasoned): ConsoleReasoned => ({
  draftedAt: isoInstant(draftedAt),
  reasons: reasons.map(reasonOf),
})

const weekNow = async (
  scope: ConsoleScope,
  now: Date
): Promise<HealthData['week']> => {
  const startsOn = weekOf(dayIn(now, recordedZone(await timeZoneOf(scope))))
  const endsOn = addDays(startsOn, 6)
  const planned = await workoutsPlannedBetween(scope, startsOn, endsOn)
  if (planned.length === 0) return null
  const done = await trainingLoadDoneBetween(scope, startsOn, endsOn)
  return {
    startsOn,
    endsOn,
    daysCovered: planned.length,
    plannedLoad: planned
      .flatMap(({ workouts }) => workouts)
      .reduce((sum, { trainingLoad }) => sum + (trainingLoad ?? 0), 0),
    doneLoad: planned.reduce((sum, { date }) => sum + (done.get(date) ?? 0), 0),
  }
}

/**
 * Reads what an operator has open of an Athlete's health data, as
 * trainwise_console_health, writing a line for the read; null when nothing is
 * open. The database decides that on every query, by its own clock.
 */
export const readHealthData = async (
  connection: HealthConnection,
  operator: string,
  athleteId: string,
  now = new Date()
): Promise<HealthData | null> => {
  if (!isId(athleteId)) return null
  const read = await connection.readOpen(
    { athleteId, operator },
    async (scope) => {
      const { tx } = scope
      await limitQueries(tx)
      // Its policy shows this role only the lines that open this Athlete to this operator now.
      const [opening] = await tx
        .select({
          reason: auditLines.reason,
          ticketNumber: auditLines.ticketNumber,
          secondsLeft: sql<number>`extract(epoch from console.health_closes_at(${auditLines.at}) - clock_timestamp())::float8`,
        })
        .from(auditLines)
        .orderBy(sql`${auditLines.at} desc`)
        .limit(1)
      if (opening === undefined) return null
      const { reason, ticketNumber, secondsLeft } = opening
      await recordAudit(tx, {
        operator,
        athleteId,
        action: 'read_health_data',
        reason,
        ticketNumber: ticketNumber ?? undefined,
      })
      const most = MOST_ROWS + 1
      return {
        secondsLeft,
        readiness: bounded(
          (await readinessJudgedOf(scope, most)).map((each) => ({
            ...each,
            reasons: each.reasons.map(reasonOf),
          }))
        ),
        checkIns: bounded(
          (await checkInsAskedOf(scope, most)).map(
            ({ day, questions, answers }) => ({
              day,
              answers: questions.map((question) => ({
                question,
                answer:
                  answers.find((each) => each.question === question)?.answer ??
                  null,
              })),
            })
          )
        ),
        timeOff: bounded(await medicalInterruptionsOf(scope, most)),
        week: await weekNow(scope, now),
        versions: bounded(
          (await versionTradeOffsOf(scope, most)).map(reasonedOf)
        ),
        proposals: bounded(
          (await proposalReasonsOf(scope, most)).map(reasonedOf)
        ),
      }
    }
  )
  return read ?? null
}
