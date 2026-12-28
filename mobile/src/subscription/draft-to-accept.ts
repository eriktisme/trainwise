import { and, eq } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import { readSeasonPlans } from '@/plan/rows'
import type { PhoneDatabase } from '@/update/update'

import { hasAccess, readEntitlement } from './entitlement'
import type { Bought } from './outcome'

/** Whether accepting this Draft waits for a subscription: only the first Season Plan does, and only once TrainWise has said there is no access. */
export const needsAccess = (db: PhoneDatabase, now: Date): boolean =>
  readSeasonPlans(db).current === undefined &&
  readEntitlement(db) !== undefined &&
  !hasAccess(db, now)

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

export const UNCLEAR_PURCHASE_TABLES = [schema.unclearPurchase]

export const readUnclearPurchase = (db: PhoneDatabase) =>
  db.select().from(schema.unclearPurchase).get()

const keepUnclear = (db: PhoneDatabase, draftId: string | undefined): void => {
  db.insert(schema.unclearPurchase)
    .values({ id: 1, draftId })
    .onConflictDoUpdate({ target: schema.unclearPurchase.id, set: { draftId } })
    .run()
}

/** Keeps how a purchase or a check ended, so an unclear one, and the Draft it was for, outlive the screen and the app. */
export const keepOutcome = (
  db: PhoneDatabase,
  outcome: Bought,
  tapped: string | undefined,
  now: Date
): void => {
  // Access came first, and settled it.
  if (hasAccess(db, now)) return
  const draftId = tapped ?? readUnclearPurchase(db)?.draftId ?? undefined
  if (outcome === 'unclear') keepUnclear(db, draftId)
  else clearTable(db, schema.unclearPurchase)
  if (outcome === 'bought' && draftId !== undefined) acceptOnAccess(db, draftId)
}

/** Has an earlier purchase that still waits accept this Draft, the one tapped last. */
export const waitsFor = (db: PhoneDatabase, tapped: string): void => {
  const kept = readDraftToAccept(db)
  if (kept !== undefined && kept !== tapped) acceptOnAccess(db, tapped)
  const unclear = readUnclearPurchase(db)
  if (unclear !== undefined && unclear.draftId !== tapped)
    keepUnclear(db, tapped)
}

/**
 * The Draft to accept now that TrainWise confirms access, once: `tapped`,
 * the one the open paywall is for, or else the kept one. None while access
 * has not arrived, nor for a Draft a newer one has replaced, which the
 * Athlete has not seen.
 */
export const takeDraftToAccept = (
  db: PhoneDatabase,
  now: Date,
  tapped?: string
): string | undefined => {
  if (!hasAccess(db, now)) return undefined
  const draftId =
    tapped ?? readDraftToAccept(db) ?? readUnclearPurchase(db)?.draftId
  clearTable(db, schema.draftToAccept)
  clearTable(db, schema.unclearPurchase)
  if (draftId === undefined || draftId === null) return undefined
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
