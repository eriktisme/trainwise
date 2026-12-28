import {
  type AccessEnded,
  accessEnded,
  type Entitlement,
  endHasPassed,
} from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import { readSeasonPlans } from '@/plan/rows'
import type { PhoneDatabase } from '@/update/update'

export type EntitlementRow = typeof schema.entitlement.$inferSelect

export const ENTITLEMENT_TABLES = [schema.entitlement]

export const readEntitlement = (
  db: PhoneDatabase
): EntitlementRow | undefined => db.select().from(schema.entitlement).get()

/** Whole on every page; the same as the phone holds is left alone, so no screen redraws for nothing. */
export const replaceEntitlement = (
  tx: PhoneDatabase,
  { endsAt, billing, ...given }: Entitlement
): void => {
  const row: EntitlementRow = {
    id: 1,
    ...given,
    endsAt: endsAt === null ? null : new Date(endsAt),
    billing: billing ?? null,
  }
  const held = readEntitlement(tx)
  if (
    held !== undefined &&
    held.active === row.active &&
    held.endsAt?.getTime() === row.endsAt?.getTime() &&
    held.kind === row.kind &&
    held.store === row.store &&
    held.billing === row.billing &&
    held.renews === row.renews &&
    held.hadTrial === row.hadTrial
  )
    return
  clearTable(tx, schema.entitlement)
  tx.insert(schema.entitlement).values(row).run()
}

/** Whether a subscription gives the access, not free time TrainWise gave, which says nothing about a purchase. */
export const hasSubscription = (db: PhoneDatabase, now: Date): boolean =>
  hasAccess(db, now) && readEntitlement(db)?.kind !== 'granted'

/** What ended, once the Athlete's access did, so TrainWise only shows what it holds; undefined until an Update says so. */
export const readEnded = (
  db: PhoneDatabase,
  now = new Date()
): AccessEnded | undefined => {
  const held = readEntitlement(db)
  return held === undefined ? undefined : endedOf(held, now)
}

export const endedOf = (
  held: EntitlementRow,
  now: Date
): AccessEnded | undefined =>
  accessEnded({ ...held, endsAt: held.endsAt?.toISOString() ?? null }, now)

export const endPassed = (
  { store, endsAt }: EntitlementRow,
  now: Date
): boolean =>
  endHasPassed({ store, endsAt: endsAt?.toISOString() ?? null }, now)

/** Whether the Athlete's plan stays as it is, since their access ended; until they accept a first one, they may still set it up. */
export const planStays = (db: PhoneDatabase, now = new Date()): boolean =>
  readEnded(db, now) !== undefined && readSeasonPlans(db).current !== undefined

/** Whether the Athlete has access now, as TrainWise last said; a phone long without signal stops where the server would. */
export const hasAccess = (db: PhoneDatabase, now: Date): boolean => {
  const held = readEntitlement(db)
  return held !== undefined && held.active && !endPassed(held, now)
}
