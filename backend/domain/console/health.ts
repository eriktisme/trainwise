import {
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
import { addDays } from '@/domain/engine'
import { dayIn, isoInstant, recordedZone } from '@/domain/platform/time-zone'

import { bounded, MOST_ROWS } from './bounded'
import { limitQueries, lookAt, recordAudit } from './look'
import { reasonSentence } from './reasons'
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

const isId = (value: unknown) => z.uuid().safeParse(value).success

const reasonedOf = ({ draftedAt, reasons }: Reasoned): ConsoleReasoned => ({
  draftedAt: isoInstant(draftedAt),
  reasons: reasons.map(reasonSentence),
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

// The opening the database lets this transaction read through.
const openingOf = async (tx: ConsoleScope['tx']) => {
  await limitQueries(tx)
  const [opening] = await tx
    .select({
      reason: auditLines.reason,
      ticketNumber: auditLines.ticketNumber,
      secondsLeft: sql<number>`extract(epoch from console.health_closes_at(${auditLines.at}) - clock_timestamp())::float8`,
    })
    .from(auditLines)
    .where(sql`${auditLines.id} = console.open_health_line_id()`)
  return (
    opening && { ...opening, ticketNumber: opening.ticketNumber ?? undefined }
  )
}

/**
 * Ends what an operator has open of an Athlete's health data, by writing the
 * audit line that the database then refuses every earlier opening for. With
 * nothing open, closed already or run out, there is nothing to end and no line.
 */
export const closeHealthData = async (
  connection: HealthConnection,
  operator: string,
  athleteId: string
): Promise<void> => {
  if (!isId(athleteId)) return
  await connection.whileOpen({ athleteId, operator }, async ({ tx }) => {
    const opening = await openingOf(tx)
    if (opening === undefined) return
    const { reason, ticketNumber } = opening
    await recordAudit(tx, {
      operator,
      athleteId,
      action: 'closed_health_data',
      reason,
      ticketNumber,
    })
  })
}

// Postgres's insufficient_privilege, for a row its policy refuses as for a missing grant.
const refused = (error: unknown): boolean =>
  error instanceof Error &&
  (Reflect.get(error, 'code') === '42501' || refused(error.cause))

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
  const read = await connection.whileOpen(
    { athleteId, operator },
    async (scope) => {
      const { tx } = scope
      const opening = await openingOf(tx)
      if (opening === undefined) return null
      const { secondsLeft, reason, ticketNumber } = opening
      try {
        // Its savepoint lets the opening be looked for again after a refusal.
        await tx.transaction((line) =>
          recordAudit(line, {
            operator,
            athleteId,
            action: 'read_health_data',
            reason,
            ticketNumber,
          })
        )
      } catch (error) {
        // Closed since it was found, so the database refused the line; refused with it still open is a fault.
        if (refused(error) && (await openingOf(tx)) === undefined) return null
        throw error
      }
      const most = MOST_ROWS + 1
      return {
        secondsLeft,
        readiness: bounded(
          (await readinessJudgedOf(scope, most)).map((each) => ({
            ...each,
            reasons: each.reasons.map(reasonSentence),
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
