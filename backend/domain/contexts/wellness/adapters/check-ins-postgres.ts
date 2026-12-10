import { and, eq, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { CheckInStore, StoredCheckIn } from '../app/check-ins'
import { checkIns } from './tables'

const STORED = {
  day: checkIns.day,
  questions: checkIns.questions,
  doubts: checkIns.doubts,
  answers: checkIns.answers,
}

/** The Athlete's Check-ins, through their own scope. */
export const postgresCheckIns = ({
  tx,
  athleteId,
}: AthleteScope): CheckInStore => {
  const on = async (day: string): Promise<StoredCheckIn | undefined> => {
    const [row] = await tx
      .select(STORED)
      .from(checkIns)
      .where(and(eq(checkIns.athleteId, athleteId), eq(checkIns.day, day)))
    return row
  }
  return {
    on,
    decide: async (decided) => {
      // Two requests deciding at once keep the first, and both answer it.
      const [kept] = await tx
        .insert(checkIns)
        .values({ athleteId, ...decided, decidedAt: sql`now()` })
        .onConflictDoNothing({ target: [checkIns.athleteId, checkIns.day] })
        .returning(STORED)
      return kept ?? (await on(decided.day)) ?? decided
    },
    answer: async (day, answers, painId) => {
      await tx
        .update(checkIns)
        .set({
          answers,
          painId: sql`coalesce(${painId}::uuid, ${checkIns.painId})`,
          answeredAt: sql`now()`,
        })
        .where(and(eq(checkIns.athleteId, athleteId), eq(checkIns.day, day)))
    },
  }
}
