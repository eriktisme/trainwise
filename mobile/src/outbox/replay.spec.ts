import type {
  Activity,
  Command,
  CommandAnswer,
  CommandAnswers,
  UpdatePage,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { sendWaiting } from './outbox'
import type { AnyApplies } from './replay'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:'), schema })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const EASY = '0193a1b2-0000-7000-8000-000000000001'
const ADDED = '0193a1b2-0000-7000-8000-000000000002'

const easy = (changes: Partial<Activity> = {}): Activity => ({
  id: EASY,
  sport: 'running',
  name: 'Easy run',
  startedAt: '2026-12-06T08:00:00.000Z',
  durationSeconds: 3600,
  distanceMeters: 10_000,
  ...changes,
})

const toRow = (activity: Activity) => ({
  ...activity,
  startedAt: new Date(activity.startedAt),
})

// Commands no screen has yet, standing in for the ones #23 and #24 bring.
const applies: AnyApplies = {
  addActivity: (tx, activity: Activity) => {
    tx.insert(schema.activities).values(toRow(activity)).run()
  },
  renameActivity: (tx, { id, name }: { id: string; name: string }) => {
    tx.update(schema.activities)
      .set({ name })
      .where(eq(schema.activities.id, id))
      .run()
  },
  shortenActivity: (
    tx,
    { id, durationSeconds }: { id: string; durationSeconds: number }
  ) => {
    tx.update(schema.activities)
      .set({ durationSeconds })
      .where(eq(schema.activities.id, id))
      .run()
  },
}

let made = 0
/** Saves a change as a screen does: applied at once, and in the outbox. */
const save = (db: PhoneDatabase, name: string, payload: unknown): string => {
  made += 1
  const id = `0193a1b2-0000-7000-8000-${String(made).padStart(12, '1')}`
  db.transaction((tx) => {
    applies[name]?.(tx, payload as never)
    tx.insert(schema.outbox)
      .values({ id, name, payload, createdAt: new Date() })
      .run()
  })
  return id
}

const update = (db: PhoneDatabase, ...changed: Activity[]) => {
  const page: UpdatePage = {
    activities: { changed, removed: [] },
    cursor: `cursor-${made}-${changed.length}`,
    hasMore: false,
  }
  return runUpdate({
    db,
    applies,
    fetchPage: async () => ({ ok: true, data: page }),
  })
}

const answer =
  (refused: readonly string[]) =>
  async (commands: readonly Command[]): Promise<ApiResult<CommandAnswers>> => ({
    ok: true,
    data: {
      answers: commands.map(({ id }): CommandAnswer =>
        refused.includes(id)
          ? { id, status: 'refused', reason: 'no', message: 'No.' }
          : { id, status: 'accepted' }
      ),
    },
  })

const shown = (db: PhoneDatabase) =>
  db
    .select({
      id: schema.activities.id,
      name: schema.activities.name,
      durationSeconds: schema.activities.durationSeconds,
      distanceMeters: schema.activities.distanceMeters,
    })
    .from(schema.activities)
    .orderBy(schema.activities.id)
    .all()

describe('what screens show', () => {
  it('loses a change TrainWise refused', async () => {
    const db = openDatabase()
    await update(db, easy())
    const add = save(db, 'addActivity', easy({ id: ADDED, name: 'Swim' }))
    const before = shown(db).map(({ id }) => id)

    await sendWaiting({ db, applies, post: answer([add]) })

    expect(before).toEqual([EASY, ADDED])
    expect(shown(db).map(({ id }) => id)).toEqual([EASY])
  })

  it('keeps a waiting change on top of an Update that changes the same Activity', async () => {
    const db = openDatabase()
    await update(db, easy())
    save(db, 'renameActivity', { id: EASY, name: 'Tempo run' })

    await update(db, easy({ distanceMeters: 12_000 }))

    expect(shown(db)).toEqual([
      {
        id: EASY,
        name: 'Tempo run',
        durationSeconds: 3600,
        distanceMeters: 12_000,
      },
    ])
  })

  it('keeps every waiting change to one Activity through a rebuild, in the order they were made', async () => {
    const db = openDatabase()
    await update(db, easy())
    save(db, 'renameActivity', { id: EASY, name: 'Tempo run' })
    save(db, 'shortenActivity', { id: EASY, durationSeconds: 1800 })
    save(db, 'renameActivity', { id: EASY, name: 'Short tempo' })

    await update(db, easy())

    expect(shown(db)).toEqual([
      {
        id: EASY,
        name: 'Short tempo',
        durationSeconds: 1800,
        distanceMeters: 10_000,
      },
    ])
  })

  it('keeps an accepted change until the next Update brings the same result', async () => {
    const db = openDatabase()
    await update(db, easy())
    save(db, 'renameActivity', { id: EASY, name: 'Tempo run' })
    const add = save(db, 'addActivity', easy({ id: ADDED, name: 'Swim' }))

    // The refusal rebuilds the table before any Update has the accepted rename.
    await sendWaiting({ db, applies, post: answer([add]) })
    const accepted = shown(db)
    await update(db, easy({ name: 'Tempo run' }))

    expect(accepted).toEqual([
      {
        id: EASY,
        name: 'Tempo run',
        durationSeconds: 3600,
        distanceMeters: 10_000,
      },
    ])
    expect(shown(db)).toEqual(accepted)
    expect(
      db
        .select()
        .from(schema.outbox)
        .where(eq(schema.outbox.status, 'accepted'))
        .all()
    ).toEqual([])
  })
})
