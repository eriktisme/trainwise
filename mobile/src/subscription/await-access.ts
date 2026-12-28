import { Athlete } from '@repo/contracts'

import { callApi } from '@/api/client'
import type { Database } from '@/db/database'
import { updateNow } from '@/update/background'

import { hasAccess, hasSubscription } from './entitlement'
import { askUntil, refreshWith } from './refresh'

export const accessArrived = (db: Database): boolean =>
  hasAccess(db, new Date())

/** Has TrainWise read the Entitlement at RevenueCat now; whether it did. */
export const refreshEntitlement = (db: Database): Promise<boolean> =>
  refreshWith(
    db,
    () => callApi('/v1/entitlement/refresh', Athlete, { method: 'POST' }),
    () => updateNow(db)
  )

/** Keeps a button working while TrainWise hears of a purchase, which usually takes seconds. */
export const awaitAccess = (db: Database): Promise<void> =>
  askUntil(
    () => hasSubscription(db, new Date()),
    // An Update brings what RevenueCat told TrainWise itself.
    async () => (await refreshEntitlement(db)) || updateNow(db)
  )
