import type { PhoneDatabase } from '@/update/update'

import {
  keepOutcome,
  readDraftToAccept,
  readUnclearPurchase,
  stillWaits,
} from './draft-to-accept'
import { readEntitlement } from './entitlement'
import type { Bought } from './outcome'

let asking = 0

/** Keeps findPurchase away while something else, such as the paywall's button, already asks the store. */
export const whileAsking = async <T>(ask: () => Promise<T>): Promise<T> => {
  asking += 1
  try {
    return await ask()
  } finally {
    asking -= 1
  }
}

/** Looks once for a purchase that is kept but has not arrived, such as one made in the App Store while the app was closed, which tells an app that is not open nothing. */
export const findPurchase = async (
  db: PhoneDatabase,
  {
    isOpen,
    checkAgain,
    awaitAccess,
  }: {
    readonly isOpen: () => boolean
    readonly checkAgain: () => Promise<Bought>
    readonly awaitAccess: () => Promise<void>
  }
): Promise<void> => {
  const unclear = readUnclearPurchase(db) !== undefined
  const waits = stillWaits(readDraftToAccept(db), readEntitlement(db))
  if (asking > 0 || (!unclear && !waits)) return
  await whileAsking(async () => {
    if ((await checkAgain()) !== 'bought' || !isOpen()) return
    if (unclear) keepOutcome(db, 'bought', undefined, new Date())
    await awaitAccess()
  })
}
