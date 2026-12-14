import { and, asc, eq, gte, lte, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'
import type { Judgement } from '@/domain/engine'

import { readiness } from '../adapters/tables'

/** Each stored morning's Readiness judgement from `from` to `to`, both included, earliest first; a morning not judged has none. */
export const judgementsBetween = (
  { tx, athleteId }: AthleteScope,
  from: string,
  to: string
): Promise<{ day: string; judgement: Judgement | null }[]> =>
  tx
    .select({
      day: sql<string>`${readiness.day}::text`,
      judgement: sql<Judgement | null>`${readiness.readiness}->>'judgement'`,
    })
    .from(readiness)
    .where(
      and(
        eq(readiness.athleteId, athleteId),
        gte(readiness.day, from),
        lte(readiness.day, to)
      )
    )
    .orderBy(asc(readiness.day))
