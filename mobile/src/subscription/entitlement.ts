import type { Entitlement } from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export type EntitlementRow = typeof schema.entitlement.$inferSelect

export const ENTITLEMENT_TABLES = [schema.entitlement]

export const readEntitlement = (
  db: PhoneDatabase
): EntitlementRow | undefined => db.select().from(schema.entitlement).get()

/** Whole on every page; the same as the phone holds is left alone, so no screen redraws for nothing. */
export const replaceEntitlement = (
  tx: PhoneDatabase,
  { endsAt, ...given }: Entitlement
): void => {
  const row: EntitlementRow = {
    id: 1,
    ...given,
    endsAt: endsAt === null ? null : new Date(endsAt),
  }
  const held = readEntitlement(tx)
  if (
    held !== undefined &&
    held.active === row.active &&
    held.endsAt?.getTime() === row.endsAt?.getTime() &&
    held.kind === row.kind &&
    held.store === row.store &&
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

/** Whether the Athlete has access now, as TrainWise last said; a phone long without signal stops at the day it ends. */
export const hasAccess = (db: PhoneDatabase, now: Date): boolean => {
  const held = readEntitlement(db)
  return (
    held !== undefined &&
    held.active &&
    (held.endsAt === null || held.endsAt > now)
  )
}
