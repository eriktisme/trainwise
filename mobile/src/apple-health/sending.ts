import { WELLNESS_BATCH_LIMIT } from '@repo/contracts'

import { appleHealthSent } from '@/db/schema'
import { saveCommand } from '@/outbox/outbox'
import type { PhoneDatabase } from '@/update/update'

import type { Summary } from './summaries'

const keyOf = ({ day, measure }: Pick<Summary, 'day' | 'measure'>) =>
  `${day} ${measure}`

/**
 * Saves the summaries not yet sent, or changed since, as `recordWellness`
 * Commands of at most `WELLNESS_BATCH_LIMIT` each, oldest day first, and
 * remembers them as sent, in one transaction. Answers how many it saved.
 */
export const saveSummaries = (
  db: PhoneDatabase,
  summaries: readonly Summary[],
  { newId, now }: { readonly newId: () => string; readonly now: Date }
): number => {
  const sent = new Map(
    db
      .select()
      .from(appleHealthSent)
      .all()
      .map((row) => [keyOf(row), row.value])
  )
  const changed = summaries
    .filter((summary) => sent.get(keyOf(summary)) !== summary.value)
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
    for (const summary of changed)
      tx.insert(appleHealthSent)
        .values(summary)
        .onConflictDoUpdate({
          target: [appleHealthSent.day, appleHealthSent.measure],
          set: { value: summary.value },
        })
        .run()
  })
  return changed.length
}
