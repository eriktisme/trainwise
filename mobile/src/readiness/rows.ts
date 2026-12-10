import type { Readiness, WellnessDay } from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

const READINESS_ID = 1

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
  clearTable(tx, schema.readiness)
  tx.insert(schema.readiness)
    .values({
      id: READINESS_ID,
      day: readiness.day,
      workedOutAt: new Date(readiness.workedOutAt),
      judgement: readiness.judgement,
      reasons: readiness.reasons,
      parts: readiness.parts,
    })
    .run()
  clearTable(tx, schema.wellnessDays)
  for (const { day, values } of wellness)
    tx.insert(schema.wellnessDays).values({ day, values }).run()
}

export const READINESS_TABLES = [schema.readiness]

export const WELLNESS_TABLES = [schema.wellnessDays]

/** The Readiness the last Update brought, or undefined before any. */
export const readReadiness = (db: PhoneDatabase): ReadinessRow | undefined =>
  db.select().from(schema.readiness).get()

/** The week of Wellness that came with it, oldest first. */
export const readWellness = (db: PhoneDatabase): WellnessRow[] =>
  db.select().from(schema.wellnessDays).orderBy(schema.wellnessDays.day).all()
