import type { Activity, ChangesPage } from '@repo/contracts'
import Database from 'better-sqlite3'
import { desc } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'

import { fetchChanges, type PhoneDatabase } from './changes'

// The same migrations the app runs on the phone, against SQLite in Node.
const openDatabase = (): PhoneDatabase => {
  const db = drizzle({
    client: new Database(':memory:'),
    schema,
  })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const activity = (id: string, name: string, startedAt: string): Activity => ({
  id,
  sport: 'running',
  name,
  startedAt,
  durationSeconds: 3600,
  distanceMeters: 10_000,
})

const page = (
  cursor: string,
  activities: Partial<ChangesPage['activities']>,
  hasMore = false
): ChangesPage => ({
  activities: { changed: [], removed: [], ...activities },
  cursor,
  hasMore,
})

const EASY = '0193a1b2-0000-7000-8000-000000000001'
const LONG = '0193a1b2-0000-7000-8000-000000000002'

/** Answers each call with the next result, and records the cursor it was asked with. */
const api = (...results: ApiResult<ChangesPage>[]) => {
  const cursors: (string | null)[] = []
  const fetchPage = async (cursor: string | null) => {
    cursors.push(cursor)
    const result = results.shift()
    if (result === undefined)
      throw new Error('asked for more pages than planned')
    return result
  }
  return { fetchPage, cursors }
}

const names = (db: PhoneDatabase) =>
  db
    .select({ name: schema.activities.name })
    .from(schema.activities)
    .orderBy(desc(schema.activities.startedAt))
    .all()
    .map(({ name }) => name)

const now = () => new Date('2026-12-07T09:30:00Z')

const syncState = (db: PhoneDatabase) =>
  db.select().from(schema.syncState).get()

const updatedAt = (db: PhoneDatabase) => syncState(db)?.updatedAt ?? null

describe('fetchChanges', () => {
  it('keeps what the API sent, so the screens have it with no signal', async () => {
    const db = openDatabase()
    const { fetchPage } = api({
      ok: true,
      data: page('c1', {
        changed: [
          activity(EASY, 'Easy run', '2026-12-05T07:00:00Z'),
          activity(LONG, 'Long run', '2026-12-06T08:00:00Z'),
        ],
      }),
    })

    expect(await fetchChanges({ db, fetchPage })).toEqual({ ok: true })
    expect(names(db)).toEqual(['Long run', 'Easy run'])
  })

  it('applies a later change and removal to what it already has', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      {
        ok: true,
        data: page('c1', {
          changed: [
            activity(EASY, 'Easy run', '2026-12-05T07:00:00Z'),
            activity(LONG, 'Long run', '2026-12-06T08:00:00Z'),
          ],
        }),
      },
      {
        ok: true,
        data: page('c2', {
          changed: [activity(EASY, 'Recovery run', '2026-12-05T07:00:00Z')],
          removed: [LONG],
        }),
      }
    )

    await fetchChanges({ db, fetchPage })
    await fetchChanges({ db, fetchPage })

    expect(names(db)).toEqual(['Recovery run'])
  })

  it('asks only for what changed since the last page it stored', async () => {
    const db = openDatabase()
    const { fetchPage, cursors } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: true, data: page('c2', {}) },
      { ok: true, data: page('c3', {}) }
    )

    await fetchChanges({ db, fetchPage })
    await fetchChanges({ db, fetchPage })

    expect(cursors).toEqual([null, 'c1', 'c2'])
  })

  it('keeps the pages it stored when the signal drops, and carries on from them', async () => {
    const db = openDatabase()
    const { fetchPage, cursors } = api(
      {
        ok: true,
        data: page(
          'c1',
          { changed: [activity(EASY, 'Easy run', '2026-12-05T07:00:00Z')] },
          true
        ),
      },
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c2', {}) }
    )

    expect(await fetchChanges({ db, fetchPage })).toEqual({
      ok: false,
      reason: 'offline',
    })
    expect(names(db)).toEqual(['Easy run'])

    await fetchChanges({ db, fetchPage })
    expect(cursors).toEqual([null, 'c1', 'c1'])
  })

  it('says it is up to date only once it has caught up with every page', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c2', {}) }
    )

    await fetchChanges({ db, fetchPage, now })
    expect(updatedAt(db)).toBeNull()

    await fetchChanges({ db, fetchPage, now })
    expect(updatedAt(db)).toEqual(now())
  })

  it('remembers why the last try failed until one works, so a screen can say so', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c1', {}) }
    )

    await fetchChanges({ db, fetchPage })
    expect(syncState(db)?.failure).toBe('offline')

    await fetchChanges({ db, fetchPage })
    expect(syncState(db)?.failure).toBeNull()
  })

  it('stops when a page promises more without moving on', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: true, data: page('c1', {}, true) }
    )

    expect(await fetchChanges({ db, fetchPage })).toEqual({
      ok: false,
      reason: 'failed',
    })
  })
})
