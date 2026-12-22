import { and, desc, eq, sql } from 'drizzle-orm'

import type { ConsoleScope } from '@/domain/db/connection'
import type { Readiness } from '@/domain/engine'

import { checkIns, readiness } from '../adapters/tables'
import type { StoredCheckIn } from '../app/check-ins'

/*
 * What the support console's health data gate asks, reading only the columns
 * its role is granted: never what was measured, or the input it was judged on.
 */

/** The newest days' Readiness, at most `limit`, newest first: what was judged and why, without any part's own value. */
export const readinessJudgedOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<Pick<Readiness, 'day' | 'judgement' | 'reasons'>[]> =>
  tx
    .select({
      day: readiness.day,
      judgement: sql<
        Readiness['judgement']
      >`${readiness.readiness}->>'judgement'`,
      reasons: sql<Readiness['reasons']>`${readiness.readiness}->'reasons'`,
    })
    .from(readiness)
    .where(eq(readiness.athleteId, athleteId))
    .orderBy(desc(readiness.day))
    .limit(limit)

/** The newest Check-ins that asked something, at most `limit`, newest first. */
export const checkInsAskedOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<Pick<StoredCheckIn, 'day' | 'questions' | 'answers'>[]> =>
  tx
    .select({
      day: checkIns.day,
      questions: checkIns.questions,
      answers: checkIns.answers,
    })
    .from(checkIns)
    .where(
      and(
        eq(checkIns.athleteId, athleteId),
        sql`jsonb_array_length(${checkIns.questions}) > 0`
      )
    )
    .orderBy(desc(checkIns.day))
    .limit(limit)
