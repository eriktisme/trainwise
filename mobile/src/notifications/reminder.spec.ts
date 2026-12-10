import {
  type CoachSettings,
  DEFAULT_COACH_SETTINGS,
  type SeasonPlanVersion,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import * as schema from '@/db/schema'
import { phase } from '@/plan/fixtures'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import type { Notifier } from './notice'
import { type Reminder, remindersOf, scheduleReminders } from './reminder'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const TUESDAY_RUN = '0193a1b2-0000-7000-8000-000000000101'
const base = phase('base', '2026-12-07', 4)

// Runs on Tuesdays and rides on Saturdays, from Monday 7 December 2026.
const current: SeasonPlanVersion = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  basedOnId: null,
  draftedAt: '2026-12-01T08:00:00Z',
  approvedAt: '2026-12-02T08:00:00Z',
  startsOn: '2026-12-07',
  phases: [
    {
      ...base,
      weeks: base.weeks.map((week) => ({
        ...week,
        workouts: week.workouts.map((each) =>
          each.date === '2026-12-08' ? { ...each, id: TUESDAY_RUN } : each
        ),
      })),
    },
  ],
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

  it('waits until quiet hours end that day, and is left out when they end the next day', async () => {
    const early = await athlete({ ...on, reminderAt: '06:30' })
    const late = await athlete({ ...on, reminderAt: '22:30' })

    expect(remindersOf(early, MONDAY_MORNING)[0]?.at).toEqual(
      new Date(2026, 11, 8, 7, 0)
    )
    expect(remindersOf(late, MONDAY_MORNING)).toEqual([])
  })

  it("is left out today once today's Workout was done", async () => {
    const db = await athlete(on)
    db.insert(schema.activities)
      .values({
        id: '0193a1b2-0000-7000-8000-000000000201',
        sport: 'running',
        name: 'Morning run',
        startedAt: new Date(2026, 11, 8, 6, 0),
        durationSeconds: 3600,
        workoutId: TUESDAY_RUN,
      })
      .run()

    const reminders = remindersOf(db, new Date(2026, 11, 8, 7, 0))

    expect(reminders.map(({ at }) => at)).toEqual([
      new Date(2026, 11, 12, 7, 30),
    ])
  })

  it('replaces those scheduled each time, and cancels them all until turned on or without permission', async () => {
    const scheduled: (readonly Reminder[])[] = []
    const phone = { permission: 'granted' }
    const notifier = {
      permission: async () => phone.permission,
      remind: async (reminders: readonly Reminder[]) => {
        scheduled.push(reminders)
      },
    } as unknown as Notifier

    await scheduleReminders(await athlete(on), notifier, MONDAY_MORNING)
    await scheduleReminders(await athlete(null), notifier, MONDAY_MORNING)
    phone.permission = 'denied'
    await scheduleReminders(await athlete(on), notifier, MONDAY_MORNING)

    expect(scheduled.map((each) => each.length)).toEqual([2, 0, 0])
  })
})
