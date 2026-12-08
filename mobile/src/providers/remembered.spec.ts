import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { PhoneDatabase } from '@/update/update'

import {
  connectionLabel,
  rememberConnection,
  rememberedConnection,
} from './remembered'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

describe("Home's Intervals.icu row", () => {
  it('says the last answer this phone had while TrainWise cannot be reached', () => {
    const db = openDatabase()
    const never = connectionLabel('unknown', rememberedConnection(db))
    rememberConnection(db, 'not connected')
    rememberConnection(db, 'connected')

    expect(never).toBeUndefined()
    expect(connectionLabel('unknown', rememberedConnection(db))).toBe(
      'Connected'
    )
  })

  it("says TrainWise's own answer over the remembered one", () => {
    expect(connectionLabel('not connected', 'connected')).toBe('Not connected')
  })

  it('says a lost connection, and keeps saying it with no signal', () => {
    const db = openDatabase()
    rememberConnection(db, 'lost')

    expect(connectionLabel('lost', 'connected')).toBe('Connection lost')
    expect(connectionLabel('unknown', rememberedConnection(db))).toBe(
      'Connection lost'
    )
  })
})
