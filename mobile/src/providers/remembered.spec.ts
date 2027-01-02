import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { PhoneDatabase } from '@/update/update'

import { rememberConnection, rememberedConnection } from './remembered'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

describe("Intervals.icu's last answer", () => {
  it('is kept on the phone, the newest one, so a lost Connection is still said when TrainWise cannot be reached', () => {
    const db = openDatabase()
    expect(rememberedConnection(db)).toBeUndefined()

    rememberConnection(db, 'connected')
    rememberConnection(db, 'lost')

    expect(rememberedConnection(db)).toBe('lost')
  })
})
