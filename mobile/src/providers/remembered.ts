import { eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

type Status = typeof schema.intervalsConnection.$inferSelect.status

const ROW_ID = 1

/** Keeps TrainWise's latest answer, so the next start with no signal can still say it. */
export const rememberConnection = (db: PhoneDatabase, status: Status): void => {
  db.insert(schema.intervalsConnection)
    .values({ id: ROW_ID, status })
    .onConflictDoUpdate({
      target: schema.intervalsConnection.id,
      set: { status },
    })
    .run()
}

/** The last answer this phone had, or undefined if it never had one. */
export const rememberedConnection = (db: PhoneDatabase): Status | undefined =>
  db
    .select({ status: schema.intervalsConnection.status })
    .from(schema.intervalsConnection)
    .where(eq(schema.intervalsConnection.id, ROW_ID))
    .get()?.status

const LABELS: Record<Status, string> = {
  connected: 'Connected',
  lost: 'Connection lost',
  'not connected': 'Not connected',
}

/**
 * What Home's Intervals.icu row says: TrainWise's answer, or with no answer
 * the last one this phone had, or nothing if it never had one.
 */
export const connectionLabel = (
  status: 'checking' | 'unknown' | Status,
  remembered: Status | undefined
): string | undefined => {
  if (status !== 'checking' && status !== 'unknown') return LABELS[status]
  return status === 'unknown' && remembered !== undefined
    ? LABELS[remembered]
    : undefined
}
