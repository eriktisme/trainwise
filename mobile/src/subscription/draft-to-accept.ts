import { and, eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import { readSeasonPlans } from '@/plan/rows'
import type { PhoneDatabase } from '@/update/update'

import { hasAccess } from './entitlement'

/** Whether accepting this Draft waits for a subscription: only the first Season Plan does. */
export const needsAccess = (db: PhoneDatabase, now: Date): boolean =>
  readSeasonPlans(db).current === undefined && !hasAccess(db, now)

/** Keeps the Draft to accept once TrainWise confirms the access just bought. */
export const acceptOnAccess = (db: PhoneDatabase, draftId: string): void => {
  db.insert(schema.draftToAccept)
    .values({ id: 1, draftId })
    .onConflictDoUpdate({ target: schema.draftToAccept.id, set: { draftId } })
    .run()
}

export const DRAFT_TO_ACCEPT_TABLES = [schema.draftToAccept]

export const readDraftToAccept = (db: PhoneDatabase): string | undefined =>
  db.select().from(schema.draftToAccept).get()?.draftId

/**
 * The Draft to accept now that TrainWise confirms access, once: the kept one,
 * or `tapped`, the one the open paywall is for. None while access has not
 * arrived, nor for a Draft a newer one has replaced, which the Athlete has
 * not seen.
 */
export const takeDraftToAccept = (
  db: PhoneDatabase,
  now: Date,
  tapped?: string
): string | undefined => {
  if (!hasAccess(db, now)) return undefined
  const draftId = readDraftToAccept(db) ?? tapped
  if (draftId === undefined) return undefined
  db.delete(schema.draftToAccept).run()
  const waits = db
    .select({ id: schema.seasonPlanVersions.id })
    .from(schema.seasonPlanVersions)
    .where(
      and(
        eq(schema.seasonPlanVersions.id, draftId),
        eq(schema.seasonPlanVersions.approved, false)
      )
    )
    .get()
  return waits?.id
}
