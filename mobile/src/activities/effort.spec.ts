import type { Activity } from '@repo/contracts'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import * as schema from '@/db/schema'
import { saveCommand } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

const RUN = '0193a1b2-0000-7000-8000-000000000002'

const run: Activity = {
  id: RUN,
  sport: 'running',
  name: 'Evening run',
  startedAt: '2026-12-10T18:05:00Z',
  durationSeconds: 3372,
  distanceMeters: 10_700,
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

const effortShown = (db: PhoneDatabase) =>
  db
    .select({ effort: schema.activities.effort })
    .from(schema.activities)
    .where(eq(schema.activities.id, RUN))
    .get()?.effort

describe('how hard an Activity felt', () => {
  it('shows at once, and stays through an Update that came before TrainWise had it', async () => {
    const db = drizzle({ client: new Database(':memory:') })
    migrate(db, {
      migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
    })
    await update(db, run)

    saveCommand(db, {
      id: '0193a1b2-0000-7000-8000-333333333331',
      name: 'rateEffort',
      payload: { activityId: RUN, effort: 8 },
      createdAt: new Date(),
    })
    const atOnce = effortShown(db)
    await update(db, { ...run, effort: null })

    expect(atOnce).toBe(8)
    expect(effortShown(db)).toBe(8)
  })
})
