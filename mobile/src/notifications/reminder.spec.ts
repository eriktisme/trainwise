import {
  type CoachSettings,
  DEFAULT_COACH_SETTINGS,
  type SeasonPlanVersion,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { phase } from '@/plan/fixtures'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { remindersOf } from './reminder'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

// Runs on Tuesdays and rides on Saturdays, from Monday 7 December 2026.
const current: SeasonPlanVersion = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  basedOnId: null,
  draftedAt: '2026-12-01T08:00:00Z',
  approvedAt: '2026-12-02T08:00:00Z',
  startsOn: '2026-12-07',
  phases: [phase('base', '2026-12-07', 4)],
}

let pages = 0
const athlete = async (coachSettings: CoachSettings | null) => {
  const db = openDatabase()
  await runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        seasonPlans: { current, draft: null },
        coachSettings,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })
  return db
}

// Monday 7 December 2026, 08:00 on the phone's clock.
const MONDAY_MORNING = new Date(2026, 11, 7, 8, 0)

const on = { ...DEFAULT_COACH_SETTINGS, dailyReminder: true }

describe('the daily reminder', () => {
  it('is never scheduled until the Athlete turns it on', async () => {
    expect(remindersOf(await athlete(null), MONDAY_MORNING)).toEqual([])
  })

  it('reminds at their time on each of the next days with a Workout, naming it', async () => {
    const db = await athlete({ ...on, reminderAt: '08:15' })

    const reminders = remindersOf(db, MONDAY_MORNING)

    expect(reminders.map(({ at }) => at)).toEqual([
      new Date(2026, 11, 8, 8, 15),
      new Date(2026, 11, 12, 8, 15),
    ])
    expect(reminders.map(({ title }) => title)).toEqual([
      expect.stringContaining('Easy run'),
      expect.stringContaining('Easy ride'),
    ])
  })

  it('waits until quiet hours end when its time falls in them', async () => {
    const db = await athlete({
      ...on,
      reminderAt: '06:30',
      quietUntil: '07:00',
    })

    const [first] = remindersOf(db, MONDAY_MORNING)

    expect(first?.at).toEqual(new Date(2026, 11, 8, 7, 0))
  })
})
