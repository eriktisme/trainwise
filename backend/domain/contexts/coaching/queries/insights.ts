import { and, asc, eq, gte, isNull, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'
import { RACES_DAYS } from '@/domain/engine'

import { insightOf } from '../adapters/insights-postgres'
import { insights } from '../adapters/tables'
import { type Insight, toneOf } from '../domain/insight'

/** The Athlete's open Insights they have not dismissed, oldest first, as an Update carries them. */
export const insightsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<Insight[]> =>
  (
    await tx
      .select()
      .from(insights)
      .where(
        and(
          eq(insights.athleteId, athleteId),
          isNull(insights.passedOn),
          isNull(insights.dismissedAt)
        )
      )
      .orderBy(asc(insights.raisedOn), asc(insights.id))
  ).map(insightOf)

/**
 * The smaller Wins raised in the Week from Monday `weekOf`, oldest first, which notified no one and wait for the Weekly Review: passed ones
 * too, since a Win holds only a week, but none the Athlete dismissed.
 */
export const smallerWinsOfWeek = async (
  { tx, athleteId }: AthleteScope,
  weekOf: string
): Promise<Insight[]> =>
  (
    await tx
      .select()
      .from(insights)
      .where(
        and(
          eq(insights.athleteId, athleteId),
          sql`${insights.raisedOn} between ${weekOf}::date and ${weekOf}::date + 6`,
          isNull(insights.dismissedAt)
        )
      )
      .orderBy(asc(insights.raisedOn), asc(insights.id))
  )
    .map(insightOf)
    .filter(({ kind }) => {
      const { win, notifies } = toneOf(kind)
      return win && !notifies
    })

/**
 * The race recaps of the last RACES_DAYS, oldest first, passed and dismissed
 * ones too, so the phone can still show a race once its recap no longer
 * holds; a day more, since the Athlete's today need not be UTC's. It reads what
 * the recap kept, not the Activity again, so the phone shows the result judged.
 */
export const raceRecapsOf = async (
  { tx, athleteId }: AthleteScope,
  at = new Date()
): Promise<Insight[]> => {
  const since = new Date(at.getTime() - (RACES_DAYS + 1) * 86_400_000)
    .toISOString()
    .slice(0, 10)
  return (
    await tx
      .select()
      .from(insights)
      .where(
        and(
          eq(insights.athleteId, athleteId),
          eq(insights.kind, 'race-recap'),
          gte(insights.raisedOn, since)
        )
      )
      .orderBy(asc(insights.raisedOn), asc(insights.id))
  ).map(insightOf)
}
