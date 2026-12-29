import { and, eq } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import { readSeasonPlans } from '@/plan/rows'
import type { PhoneDatabase } from '@/update/update'

import { type EntitlementRow, hasAccess, readEntitlement } from './entitlement'
import { type Bought, mayBuy } from './outcome'

/** Whether accepting this Draft waits for a subscription: only the first Season Plan does, and only once TrainWise has said there is no access. */
export const needsAccess = (db: PhoneDatabase, now: Date): boolean =>
  readSeasonPlans(db).current === undefined &&
  readEntitlement(db) !== undefined &&
  !hasAccess(db, now)

/** Keeps a purchase until access arrives, and the Draft to accept then, if it was made for one. */
export const acceptOnAccess = (
  db: PhoneDatabase,
  draftId: string | undefined,
  boughtAt: Date
): void => {
  const row = { draftId: draftId ?? null, boughtAt }
  db.insert(schema.draftToAccept)
    .values({ id: 1, ...row })
    .onConflictDoUpdate({ target: schema.draftToAccept.id, set: row })
    .run()
}

export const DRAFT_TO_ACCEPT_TABLES = [schema.draftToAccept]

export const readDraftToAccept = (db: PhoneDatabase) =>
  db.select().from(schema.draftToAccept).get()

/** Whether a purchase still waits for access. One whose access came and ended while the phone was off no longer does, so it may be made again. */
export const stillWaits = (
  bought: ReturnType<typeof readDraftToAccept>,
  held: EntitlementRow | undefined
): boolean =>
  bought !== undefined && !(held?.endsAt && held.endsAt > bought.boughtAt)

export const UNCLEAR_PURCHASE_TABLES = [schema.unclearPurchase]

export const readUnclearPurchase = (db: PhoneDatabase) =>
  db.select().from(schema.unclearPurchase).get()

const keepUnclear = (db: PhoneDatabase, draftId: string | undefined): void => {
  const row = { draftId: draftId ?? null }
  db.insert(schema.unclearPurchase)
    .values({ id: 1, ...row })
    .onConflictDoUpdate({ target: schema.unclearPurchase.id, set: row })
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
  // A restore names no Draft, and must not lose the one a purchase was for.
  const draftId =
    tapped ??
    readUnclearPurchase(db)?.draftId ??
    readDraftToAccept(db)?.draftId ??
    undefined
  if (outcome === 'unclear') keepUnclear(db, draftId)
  else clearTable(db, schema.unclearPurchase)
  if (outcome === 'bought') acceptOnAccess(db, draftId, now)
}

/** Keeps how it ended before asking TrainWise, which can take long enough for the app to be closed. */
export const keepThenAsk = async (
  db: PhoneDatabase,
  outcome: Bought,
  tapped: string | undefined,
  ask: () => Promise<unknown>
): Promise<void> => {
  keepOutcome(db, outcome, tapped, new Date())
  if (!mayBuy(outcome)) await ask()
}

/** Has an earlier purchase that still waits accept this Draft, the one tapped last. */
export const waitsFor = (db: PhoneDatabase, tapped: string): void => {
  const kept = readDraftToAccept(db)
  if (kept !== undefined && kept.draftId !== tapped)
    acceptOnAccess(db, tapped, kept.boughtAt)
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
    tapped ?? readDraftToAccept(db)?.draftId ?? readUnclearPurchase(db)?.draftId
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
