import type { RaceWeek } from '@repo/contracts'
import { and, eq, notInArray } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export type RaceWeekRow = typeof schema.raceWeeks.$inferSelect

export type RaceAnswer = (typeof schema.raceAnswers.$inferSelect)['answer']

/**
 * Replaces the Race Weeks with the last Update page's, which carries every
 * one still running, and forgets the ticks and answers of any that ended.
 */
export const replaceRaceWeeks = (
  tx: PhoneDatabase,
  given: readonly RaceWeek[]
): void => {
  clearTable(tx, schema.raceWeeks)
  for (const week of given)
    tx.insert(schema.raceWeeks)
      .values({
        goalEventId: week.goalEventId,
        date: week.date,
        expectedMinutes: week.expectedMinutes,
        pacing: week.pacing,
        taper: week.taper,
        fuelling: week.fuelling,
        confirm: week.confirm ?? null,
      })
      .run()
  const running = given.map(({ goalEventId }) => goalEventId)
  for (const table of [schema.fuellingTicks, schema.raceAnswers])
    tx.delete(table).where(notInArray(table.goalEventId, running)).run()
}

export const RACE_WEEK_TABLES = [schema.raceWeeks]

export const readRaceWeeks = (db: PhoneDatabase): RaceWeekRow[] =>
  db.select().from(schema.raceWeeks).orderBy(schema.raceWeeks.date).all()

export const TICK_TABLES = [schema.fuellingTicks]

/** The codes of the steps ticked for one Goal Event. */
export const readTicks = (db: PhoneDatabase, goalEventId: string): string[] =>
  db
    .select({ code: schema.fuellingTicks.code })
    .from(schema.fuellingTicks)
    .where(eq(schema.fuellingTicks.goalEventId, goalEventId))
    .all()
    .map(({ code }) => code)

/** Ticks a step, or takes its tick away; only this phone keeps it. */
export const toggleTick = (
  db: PhoneDatabase,
  goalEventId: string,
  code: string,
  ticked: boolean
): void => {
  if (ticked)
    db.insert(schema.fuellingTicks)
      .values({ goalEventId, code })
      .onConflictDoNothing()
      .run()
  else
    db.delete(schema.fuellingTicks)
      .where(
        and(
          eq(schema.fuellingTicks.goalEventId, goalEventId),
          eq(schema.fuellingTicks.code, code)
        )
      )
      .run()
}

export const ANSWER_TABLES = [schema.raceAnswers]

/** Whether the Athlete still races, for this Goal Event and this Pain Report, or undefined before they say. */
export const readRaceAnswer = (
  db: PhoneDatabase,
  goalEventId: string,
  painReportId: string
): RaceAnswer | undefined =>
  db
    .select({ answer: schema.raceAnswers.answer })
    .from(schema.raceAnswers)
    .where(
      and(
        eq(schema.raceAnswers.goalEventId, goalEventId),
        eq(schema.raceAnswers.painReportId, painReportId)
      )
    )
    .get()?.answer

export const saveRaceAnswer = (
  db: PhoneDatabase,
  goalEventId: string,
  painReportId: string,
  answer: RaceAnswer
): void => {
  db.insert(schema.raceAnswers)
    .values({ goalEventId, painReportId, answer })
    .onConflictDoUpdate({
      target: [schema.raceAnswers.goalEventId, schema.raceAnswers.painReportId],
      set: { answer },
    })
    .run()
}
