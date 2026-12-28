import { type Entitlement, hasLapsed } from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

const ROW = 1

export const ENTITLEMENT_TABLES = [schema.entitlement]

export const readEntitlement = (db: PhoneDatabase) =>
  db.select().from(schema.entitlement).get()

/** Whether the Athlete's access ended, so TrainWise only shows what it holds; false until an Update says so. */
export const readEnded = (db: PhoneDatabase, now = new Date()): boolean => {
  const held = readEntitlement(db)
  return held !== undefined && hasLapsed(held, now)
}

/** Whole on every page; the same as the phone holds is left alone, so no screen redraws for nothing. */
export const replaceEntitlement = (
  tx: PhoneDatabase,
  { active, endsAt, kind, store, renews, hadTrial }: Entitlement
): void => {
  const row = { id: ROW, active, endsAt, kind, store, renews, hadTrial }
  if (JSON.stringify(readEntitlement(tx)) === JSON.stringify(row)) return
  clearTable(tx, schema.entitlement)
  tx.insert(schema.entitlement).values(row).run()
}
