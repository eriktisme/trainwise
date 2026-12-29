import { and, desc, eq, gte, max, sql, sum } from 'drizzle-orm'

import type { AthleteScope, ConsoleScope } from '@/domain/db/connection'
import { utcDayOf } from '@/domain/platform/time-zone'

import { spendCapRaises, turns } from '../adapters/tables'
import {
  HIGHEST_SPEND_CAP,
  monthStartOf,
  resumesOn,
  type Spend,
  SPEND_CAP,
} from '../domain/spend'

const capOf = (scope: AthleteScope | ConsoleScope, monthStart: Date) =>
  scope.tx
    .select({
      capMicros: max(spendCapRaises.capMicros),
      raisedAt: max(spendCapRaises.raisedAt),
    })
    .from(spendCapRaises)
    .where(
      and(
        eq(spendCapRaises.athleteId, scope.athleteId),
        eq(spendCapRaises.month, utcDayOf(monthStart))
      )
    )

/** What the Athlete's calls to the model cost since the month began, with the most any running one may, against their own Spend Cap of that month. */
export const spendSince = async (
  scope: AthleteScope | ConsoleScope,
  monthStart: Date
): Promise<Spend> => {
  const { tx, athleteId } = scope
  const [row] = await tx
    .select({ spent: sum(sql`${turns.costMicros} + ${turns.heldMicros}`) })
    .from(turns)
    .where(and(eq(turns.athleteId, athleteId), gte(turns.askedAt, monthStart)))
  const [raised] = await capOf(scope, monthStart)
  return {
    spentMicros: Number(row?.spent ?? 0),
    capMicros: raised?.capMicros ?? SPEND_CAP,
  }
}

/** When the Athlete's Spend Cap of this month was last raised, or null, so a phone the cap stopped before then asks again. */
export const spendCapRaisedAt = async (
  athlete: AthleteScope,
  now: Date
): Promise<Date | null> =>
  (await capOf(athlete, monthStartOf(now)))[0]?.raisedAt ?? null

/** Where an Athlete stands against their Spend Cap this month, as the Coach counts it before every call. */
export interface MonthSpend extends Spend {
  readonly reached: boolean
  /** The most their cap can be raised to. */
  readonly highestCapMicros: number
  /** The day it starts over, in UTC, as YYYY-MM-DD. */
  readonly resetsOn: string
}

export const monthSpendOf = async (
  scope: ConsoleScope,
  now: Date
): Promise<MonthSpend> => {
  const spend = await spendSince(scope, monthStartOf(now))
  return {
    ...spend,
    highestCapMicros: HIGHEST_SPEND_CAP,
    reached: spend.spentMicros >= spend.capMicros,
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
