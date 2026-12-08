import type { Activity } from '@repo/contracts'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import * as schema from '@/db/schema'
import { saveCommand } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const RIDE = '0193a1b2-0000-7000-8000-000000000001'
const RUN = '0193a1b2-0000-7000-8000-000000000002'
const SPIN = '0193a1b2-0000-7000-8000-0000000000b1'
const EASY_RUN = '0193a1b2-0000-7000-8000-0000000000b2'

const activity = (id: string, match: Activity['match']): Activity => ({
  id,
  sport: 'cycling',
  name: 'Lunch ride',
  startedAt: '2026-12-10T12:10:00Z',
  durationSeconds: 5520,
  distanceMeters: 41_000,
  match,
})

const COMPARISON = {
  completion: 'completed',
  time: null,
  trainingLoad: null,
  steps: null,
} as const

const holding = async (...activities: Activity[]) => {
  const db = openDatabase()
  await runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: activities, removed: [] },
        cursor: 'c1',
        hasMore: false,
      },
    }),
  })
  return db
}

let made = 0
const answer = (
  db: PhoneDatabase,
  payload: Parameters<typeof saveCommand>[1]['payload']
) => {
  made += 1
  saveCommand(db, {
    id: `0193a1b2-0000-7000-8000-${String(made).padStart(12, '3')}`,
    name: 'explainActivity',
    payload,
    createdAt: new Date(),
  })
}

const shown = (db: PhoneDatabase, id: string) =>
  db
    .select({
      workoutId: schema.activities.workoutId,
      match: schema.activities.match,
    })
    .from(schema.activities)
    .where(eq(schema.activities.id, id))
    .get()

describe("the Athlete's answer about an Activity that matched nothing", () => {
  it('shows at once, before TrainWise has it: done in place of a Workout counts as it, extra as none', async () => {
    const db = await holding(activity(RIDE, { status: 'unmatched' }))

    answer(db, { activityId: RIDE, answer: 'replaced', workoutId: SPIN })
    const replaced = shown(db, RIDE)
    answer(db, { activityId: RIDE, answer: 'extra' })

    expect(replaced).toEqual({
      workoutId: SPIN,
      match: { status: 'replaced', workoutId: SPIN, comparison: null },
    })
    expect(shown(db, RIDE)).toEqual({
      workoutId: null,
      match: { status: 'extra' },
    })
  })

  it('changes nothing TrainWise would refuse: an Activity matched without asking, or a Workout another Activity counts as', async () => {
    const db = await holding(
      activity(RIDE, { status: 'unmatched' }),
      activity(RUN, {
        status: 'matched',
        workoutId: EASY_RUN,
        workoutDate: '2026-12-10',
        comparison: COMPARISON,
      })
    )

    answer(db, { activityId: RIDE, answer: 'replaced', workoutId: EASY_RUN })
    answer(db, { activityId: RUN, answer: 'not-training' })

    expect(shown(db, RIDE)).toEqual({
      workoutId: null,
      match: { status: 'unmatched' },
    })
    expect(shown(db, RUN)?.match?.status).toBe('matched')
  })
})
