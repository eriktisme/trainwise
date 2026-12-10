import type { RaceWeek } from '@repo/contracts'
import { and, eq, lt } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export type RaceWeekRow = typeof schema.raceWeeks.$inferSelect

export type RaceAnswer = (typeof schema.raceAnswers.$inferSelect)['answer']

/**
 * Replaces the Race Weeks with the last Update page's, which carries every
 * one still running. Ticks and answers are forgotten only once their day has
 * passed, since a Race Week can drop out for a while, such as for a moved
 * Goal Event waiting for approval.
 */
export const replaceRaceWeeks = (
  tx: PhoneDatabase,
  given: readonly RaceWeek[],
  today: string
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
  for (const table of [schema.fuellingTicks, schema.raceAnswers])
    tx.delete(table).where(lt(table.date, today)).run()
}

export const RACE_WEEK_TABLES = [schema.raceWeeks]

export const readRaceWeeks = (db: PhoneDatabase): RaceWeekRow[] =>
  db.select().from(schema.raceWeeks).orderBy(schema.raceWeeks.date).all()

export const TICK_TABLES = [schema.fuellingTicks]

/** Every ticked step, by Goal Event and code. */
export const readFuellingTicks = (db: PhoneDatabase) =>
  db.select().from(schema.fuellingTicks).all()

/** Ticks a step of the Race Week on `date`, or takes its tick away; only this phone keeps it. */
export const toggleTick = (
  db: PhoneDatabase,
  { goalEventId, date }: Pick<RaceWeek, 'goalEventId' | 'date'>,
  code: string,
  ticked: boolean
): void => {
  if (ticked)
    db.insert(schema.fuellingTicks)
      .values({ goalEventId, code, date })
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

/** Whether the Athlete still races, by Goal Event and Pain Report, with the Restriction they answered under. */
export const readRaceAnswers = (db: PhoneDatabase) =>
  db.select().from(schema.raceAnswers).all()

export const saveRaceAnswer = (
  db: PhoneDatabase,
  { goalEventId, date }: Pick<RaceWeek, 'goalEventId' | 'date'>,
  { pain, restriction }: NonNullable<RaceWeek['confirm']>,
  answer: RaceAnswer
): void => {
  db.insert(schema.raceAnswers)
    .values({ goalEventId, painReportId: pain, answer, restriction, date })
    .onConflictDoUpdate({
      target: [schema.raceAnswers.goalEventId, schema.raceAnswers.painReportId],
      set: { answer, restriction, date },
    })
    .run()
}
