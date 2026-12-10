import type { Readiness, WellnessDay } from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

const READINESS_ID = 1

const sameRows = (a: readonly unknown[], b: readonly unknown[]) =>
  JSON.stringify(a) === JSON.stringify(b)

export type ReadinessRow = typeof schema.readiness.$inferSelect

export type WellnessRow = typeof schema.wellnessDays.$inferSelect

/**
 * Replaces the phone's Readiness and its week of Wellness with the last
 * Update page's, never merging, so a day the API no longer sends is gone.
 */
export const replaceReadiness = (
  tx: PhoneDatabase,
  readiness: Readiness,
  wellness: readonly WellnessDay[]
): void => {
  const row = {
    id: READINESS_ID,
    day: readiness.day,
    workedOutAt: new Date(readiness.workedOutAt),
    judgement: readiness.judgement,
    reasons: readiness.reasons,
    parts: readiness.parts,
  }
  // The same as the phone holds is left alone, so Home and the screen never redraw for nothing.
  if (!sameRows(tx.select().from(schema.readiness).all(), [row])) {
    clearTable(tx, schema.readiness)
    tx.insert(schema.readiness).values(row).run()
  }
  const days = wellness.map(({ day, values }) => ({ day, values }))
  if (sameRows(readWellness(tx), days)) return
  clearTable(tx, schema.wellnessDays)
  for (const day of days) tx.insert(schema.wellnessDays).values(day).run()
}

export const READINESS_TABLES = [schema.readiness]

export const WELLNESS_TABLES = [schema.wellnessDays]

/** The Readiness the last Update brought, or undefined before any. */
export const readReadiness = (db: PhoneDatabase): ReadinessRow | undefined =>
  db.select().from(schema.readiness).get()

/** The week of Wellness that came with it, oldest first. */
export const readWellness = (db: PhoneDatabase): WellnessRow[] =>
  db.select().from(schema.wellnessDays).orderBy(schema.wellnessDays.day).all()
