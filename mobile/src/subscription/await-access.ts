import type { Database } from '@/db/database'
import { updateNow } from '@/update/background'
import { LONGER_AFTER_MS } from '@/ui/wait-stage'

import { hasAccess } from './entitlement'

const ASK_EVERY_MS = 2000

export const accessArrived = (db: Database): boolean =>
  hasAccess(db, new Date())

/** Keeps a button working while TrainWise hears of a purchase, which usually takes seconds. */
export const awaitAccess = async (db: Database): Promise<void> => {
  const until = Date.now() + LONGER_AFTER_MS
  while (!accessArrived(db) && Date.now() < until) {
    await Promise.race([
      updateNow(db),
      new Promise((resolve) => setTimeout(resolve, until - Date.now())),
    ])
    if (!accessArrived(db))
      await new Promise((resolve) => setTimeout(resolve, ASK_EVERY_MS))
  }
}
