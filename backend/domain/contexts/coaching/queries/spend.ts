import { and, desc, eq, gte, sql, sum } from 'drizzle-orm'

import type { AthleteScope, ConsoleScope } from '@/domain/db/connection'

import { turns } from '../adapters/tables'
import { monthStartOf, resumesOn, SPEND_CAP } from '../domain/spend'

/** What the Athlete's calls to the model cost since `from`, with the most any running one may, in millionths of a dollar. */
export const spentSince = async (
  { tx, athleteId }: AthleteScope | ConsoleScope,
  from: Date
): Promise<number> => {
  const [row] = await tx
    .select({ spent: sum(sql`${turns.costMicros} + ${turns.heldMicros}`) })
    .from(turns)
    .where(and(eq(turns.athleteId, athleteId), gte(turns.askedAt, from)))
  return Number(row?.spent ?? 0)
}

/** Where an Athlete stands against the Spend Cap this month, as the Coach counts it before every call. */
export interface MonthSpend {
  readonly spentMicros: number
  readonly capMicros: number
  readonly reached: boolean
  /** The day it starts over, in UTC, as YYYY-MM-DD. */
  readonly resetsOn: string
}

export const monthSpendOf = async (
  scope: ConsoleScope,
  now: Date
): Promise<MonthSpend> => {
  const spentMicros = await spentSince(scope, monthStartOf(now))
  return {
    spentMicros,
    capMicros: SPEND_CAP,
    reached: spentMicros >= SPEND_CAP,
    resetsOn: resumesOn(now),
  }
}

/** What one turn cost, and never a word of it. */
export interface TurnCost {
  readonly askedAt: Date
  readonly costMicros: number
  /** The most its running call may still add. */
  readonly heldMicros: number
}

/** The newest turns with the Coach, at most `limit`, newest first; one whose Conversation was deleted still has its cost. */
export const turnCostsOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<TurnCost[]> =>
  tx
    .select({
      askedAt: turns.askedAt,
      costMicros: turns.costMicros,
      heldMicros: turns.heldMicros,
    })
    .from(turns)
    .where(eq(turns.athleteId, athleteId))
    .orderBy(desc(turns.askedAt))
    .limit(limit)
