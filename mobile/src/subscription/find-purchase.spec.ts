import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { expect, it } from 'vitest'

import {
  keepOutcome,
  readDraftToAccept,
  readUnclearPurchase,
} from './draft-to-accept'
import { findPurchase, whileAsking } from './find-purchase'
import type { Bought } from './outcome'

const phone = () => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  let asked = 0
  const comesToTheFront = (store: Bought) =>
    findPurchase(db, {
      isOpen: () => true,
      checkAgain: async () => {
        asked += 1
        return store
      },
      awaitAccess: async () => undefined,
    })
  return { db, comesToTheFront, asked: () => asked }
}

it('finds a purchase the next time the app comes to the front, when the first look had no signal', async () => {
  const { db, comesToTheFront } = phone()
  keepOutcome(db, 'unclear', undefined, new Date())
  await comesToTheFront('offline')
  expect(readUnclearPurchase(db)).toBeDefined()
  await comesToTheFront('bought')
  expect(readUnclearPurchase(db)).toBeUndefined()
  expect(readDraftToAccept(db)).toBeDefined()
})

it('asks the store nothing without a kept purchase, or while the paywall already does', async () => {
  const { db, comesToTheFront, asked } = phone()
  await comesToTheFront('bought')
  keepOutcome(db, 'unclear', undefined, new Date())
  await whileAsking(() => comesToTheFront('bought'))
  expect(asked()).toBe(0)
  await comesToTheFront('bought')
  expect(asked()).toBe(1)
})
