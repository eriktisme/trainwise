import type { ThresholdChange } from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export type ThresholdHistoryRow = typeof schema.thresholdHistory.$inferSelect

/** Replaces the Threshold history with the last Update page's, which carries it whole; the same as the phone holds is left alone, so no screen redraws for nothing. */
export const replaceThresholdHistory = (
  tx: PhoneDatabase,
  changes: readonly ThresholdChange[]
): void => {
  const held = readThresholdHistory(tx)
  if (
    held.length === changes.length &&
    held.every(
      (row, index) =>
        row.sport === changes[index]?.sport &&
        row.measure === changes[index]?.measure &&
        row.value === changes[index]?.value &&
        row.setAt.getTime() === Date.parse(changes[index]?.setAt ?? '')
    )
  )
    return
  clearTable(tx, schema.thresholdHistory)
  for (const change of changes)
    tx.insert(schema.thresholdHistory)
      .values({ ...change, setAt: new Date(change.setAt) })
      .run()
}

export const THRESHOLD_HISTORY_TABLES = [schema.thresholdHistory]

/** Every change on the phone, in the order TrainWise sent them, oldest first. */
export const readThresholdHistory = (
  db: PhoneDatabase
): ThresholdHistoryRow[] =>
  db
    .select()
    .from(schema.thresholdHistory)
    .orderBy(schema.thresholdHistory.id)
    .all()
