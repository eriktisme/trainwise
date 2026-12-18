import type { Activity } from '@repo/contracts'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import * as schema from '@/db/schema'
import { saveCommand } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

const RUN = '0193a1b2-0000-7000-8000-000000000003'

const run: Activity = {
  id: RUN,
  sport: 'running',
  name: 'Track session',
  startedAt: '2026-12-10T18:05:00Z',
  durationSeconds: 3000,
  distanceMeters: 10_000,
  bestEfforts: [{ meters: 10_000, seconds: 1600 }],
}

const update = (db: PhoneDatabase, activity: Activity) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [activity], removed: [] },
        cursor: 'c1',
        hasMore: false,
      },
    }),
  })

const hidden = (db: PhoneDatabase) =>
  db
    .select({
      all: schema.activities.bestsHidden,
      one: schema.activities.hiddenEfforts,
    })
    .from(schema.activities)
    .where(eq(schema.activities.id, RUN))
    .get()

const hide = (
  db: PhoneDatabase,
  id: string,
  payload: { hidden: boolean; measure?: number }
) =>
  saveCommand(db, {
    id,
    name: 'hideBests',
    payload: { activityId: RUN, ...payload },
    createdAt: new Date(),
  })

describe('hiding an Activity from Bests', () => {
  it('shows at once, all of it or one effort, stays through an Update that came before TrainWise had it, and is undone the same way', async () => {
    const db = drizzle({ client: new Database(':memory:') })
    migrate(db, {
      migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
    })
    await update(db, run)

    hide(db, '0193a1b2-0000-7000-8000-444444444441', { hidden: true })
    hide(db, '0193a1b2-0000-7000-8000-444444444443', {
      hidden: true,
      measure: 10_000,
    })
    const atOnce = hidden(db)
    await update(db, { ...run, bestsHidden: false, hiddenEfforts: [] })
    const afterUpdate = hidden(db)
    hide(db, '0193a1b2-0000-7000-8000-444444444442', { hidden: false })
    hide(db, '0193a1b2-0000-7000-8000-444444444444', {
      hidden: false,
      measure: 10_000,
    })

    expect([atOnce, afterUpdate, hidden(db)]).toEqual([
      { all: true, one: [10_000] },
      { all: true, one: [10_000] },
      { all: false, one: [] },
    ])
  })
})
