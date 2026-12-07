import type { Activity, UpdatePage } from '@repo/contracts'
import Database from 'better-sqlite3'
import { desc } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'

import { readImportProgress, runUpdate, type PhoneDatabase } from './update'

// The same migrations the app runs on the phone, against SQLite in Node.
const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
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
  activities: Partial<UpdatePage['activities']>,
  hasMore = false
): UpdatePage => ({
  activities: { changed: [], removed: [], ...activities },
  cursor,
  hasMore,
})

const EASY = '0193a1b2-0000-7000-8000-000000000001'
const LONG = '0193a1b2-0000-7000-8000-000000000002'

/** Answers each call with the next result, and records the cursor it was asked with. */
const api = (...results: ApiResult<UpdatePage>[]) => {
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

const updateState = (db: PhoneDatabase) =>
  db.select().from(schema.updateState).get()

const updatedAt = (db: PhoneDatabase) => updateState(db)?.updatedAt ?? null

describe('runUpdate', () => {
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

    expect(await runUpdate({ db, fetchPage })).toEqual({ ok: true })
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

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(names(db)).toEqual(['Recovery run'])
  })

  it('asks only for what changed since the last page it stored', async () => {
    const db = openDatabase()
    const { fetchPage, cursors } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: true, data: page('c2', {}) },
      { ok: true, data: page('c3', {}) }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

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

    expect(await runUpdate({ db, fetchPage })).toEqual({
      ok: false,
      reason: 'offline',
    })
    expect(names(db)).toEqual(['Easy run'])

    await runUpdate({ db, fetchPage })
    expect(cursors).toEqual([null, 'c1', 'c1'])
  })

  it('says it is up to date only once it has caught up with every page', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c2', {}) }
    )

    await runUpdate({ db, fetchPage, now })
    expect(updatedAt(db)).toBeNull()

    await runUpdate({ db, fetchPage, now })
    expect(updatedAt(db)).toEqual(now())
  })

  it('remembers why the last try failed until one works, so a screen can say so', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c1', {}) }
    )

    await runUpdate({ db, fetchPage })
    expect(updateState(db)?.failure).toBe('offline')

    await runUpdate({ db, fetchPage })
    expect(updateState(db)?.failure).toBeNull()
  })

  it('shows no failure when the API only asks it to slow down', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}) },
      { ok: false, reason: 'rate limited' }
    )

    await runUpdate({ db, fetchPage })
    const outcome = await runUpdate({ db, fetchPage })

    expect(outcome).toEqual({ ok: false, reason: 'rate limited' })
    expect(updateState(db)?.failure).toBeNull()
  })

  it('stops when a page promises more without moving on', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: true, data: page('c1', {}, true) }
    )

    expect(await runUpdate({ db, fetchPage })).toEqual({
      ok: false,
      reason: 'failed',
    })
  })
})

describe('the Import on the phone', () => {
  const running = {
    status: 'running' as const,
    activities: 500,
    startedAt: '2026-12-07T09:00:00.000Z',
    finishedAt: null,
  }

  it('keeps the Import each page carries, and follows it while it runs', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: { ...page('c1', {}), import: running } },
      {
        ok: true,
        data: {
          ...page('c2', {}),
          import: {
            ...running,
            status: 'done',
            activities: 1037,
            finishedAt: '2026-12-07T09:02:00.000Z',
          },
        },
      }
    )

    await runUpdate({ db, fetchPage })
    const partWay = readImportProgress(db)
    await runUpdate({ db, fetchPage })
    const finished = readImportProgress(db)

    expect(partWay).toMatchObject({ status: 'running', activities: 500 })
    expect(finished).toMatchObject({
      status: 'done',
      activities: 1037,
      finishedAt: new Date('2026-12-07T09:02:00.000Z'),
    })
  })

  it('forgets the Import once the API says there is none, such as after a disconnect', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: { ...page('c1', {}), import: running } },
      { ok: true, data: { ...page('c2', {}), import: null } }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(readImportProgress(db)).toBeUndefined()
  })

  it('leaves the Import as it was when an older API says nothing about it', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: { ...page('c1', {}), import: running } },
      { ok: true, data: page('c2', {}) }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(readImportProgress(db)).toMatchObject({ activities: 500 })
  })
})
