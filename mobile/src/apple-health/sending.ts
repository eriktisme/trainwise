import { type RecordWellness, WELLNESS_BATCH_LIMIT } from '@repo/contracts'
import { asc, eq } from 'drizzle-orm'

import { appleHealthSent, outbox } from '@/db/schema'
import { saveCommand } from '@/outbox/outbox'
import type { PhoneDatabase } from '@/update/update'

import type { Summary } from './summaries'

const keyOf = ({ day, measure }: Pick<Summary, 'day' | 'measure'>) =>
  `${day} ${measure}`

/**
 * What TrainWise already has or is about to get: each value it accepted,
 * overlaid by every `recordWellness` still in the outbox, oldest first. A
 * refused one counts until the Athlete dismisses it, so it is not sent again
 * every read, and is sent again after.
 */
const known = (db: PhoneDatabase): Map<string, number> => {
  const values = new Map(
    db
      .select()
      .from(appleHealthSent)
      .all()
      .map((row) => [keyOf(row), row.value])
  )
  for (const { payload } of db
    .select({ payload: outbox.payload })
    .from(outbox)
    .where(eq(outbox.name, 'recordWellness'))
    .orderBy(asc(outbox.position))
    .all())
    for (const value of (payload as RecordWellness).values)
      values.set(keyOf(value), value.value)
  return values
}

/**
 * Saves the summaries TrainWise does not have yet, or has another value of,
 * as `recordWellness` Commands of at most `WELLNESS_BATCH_LIMIT` each, oldest
 * day first, in one transaction. Answers how many it saved.
 */
export const saveSummaries = (
  db: PhoneDatabase,
  summaries: readonly Summary[],
  { newId, now }: { readonly newId: () => string; readonly now: Date }
): number => {
  const has = known(db)
  const changed = summaries
    .filter((summary) => has.get(keyOf(summary)) !== summary.value)
    .toSorted((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
  if (changed.length === 0) return 0
  db.transaction((tx) => {
    for (let at = 0; at < changed.length; at += WELLNESS_BATCH_LIMIT)
      saveCommand(tx, {
        id: newId(),
        name: 'recordWellness',
        payload: {
          provider: 'apple health',
          values: changed
            .slice(at, at + WELLNESS_BATCH_LIMIT)
            .map(({ day, measure, value }) => ({ day, measure, value })),
        },
        createdAt: now,
      })
  })
  return changed.length
}
