import type { SpendCapRaise, SpendCapRefusal } from '@repo/contracts'
import { sql } from 'drizzle-orm'

import type { ConsoleScope } from '@/domain/db/connection'
import { utcDayOf } from '@/domain/platform/time-zone'

import {
  HIGHEST_SPEND_CAP,
  monthStartOf,
  resumesOn,
  SPEND_CAP,
} from '../domain/spend'
import { spendSince } from '../queries/spend'
import { spendCapRaises } from './tables'

/**
 * Raises the Athlete's Spend Cap for the month that ends on `resetsOn`, which
 * must still be the current one, so a raise meant for a month just over never
 * lands on the next. The same raise again adds nothing.
 */
export const raiseSpendCap = async (
  scope: ConsoleScope,
  { capMicros, resetsOn }: SpendCapRaise
): Promise<'raised' | 'raised already' | SpendCapRefusal> => {
  if (capMicros <= SPEND_CAP || capMicros > HIGHEST_SPEND_CAP)
    return 'out of range'
  // The database's clock, which its policy holds the month to as well.
  const { rows } = await scope.tx.execute<{ at: string }>(
    sql`select (extract(epoch from now()) * 1000)::bigint as at`
  )
  const now = new Date(Number(rows[0]?.at))
  if (resumesOn(now) !== resetsOn) return 'month over'
  const month = monthStartOf(now)
  if (capMicros < (await spendSince(scope, month)).capMicros)
    return 'below their cap'
  // Only the columns the console may write; Drizzle's insert would name every column, even as default.
  const added = await scope.tx.execute(sql`
    insert into ${spendCapRaises} (athlete_id, month, cap_micros)
    values (${scope.athleteId}, ${utcDayOf(month)}, ${capMicros})
    on conflict do nothing
  `)
  return !Array.isArray(added) && added.rowCount === 0
    ? 'raised already'
    : 'raised'
}
