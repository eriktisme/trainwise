import {
  type CoachSettings,
  DEFAULT_COACH_SETTINGS,
  type Entitlement,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { runUpdate } from '@/update/update'

import type { Notifier, Permission } from './notice'
import type { Reminder } from './reminder'
import { scheduleTrialReminder } from './trial'

// Started on Monday 7 December 2026 at 18:30 on the phone's clock, so it ends two weeks later.
const NOW = new Date(2026, 11, 7, 18, 30)
const trial: Entitlement = {
  active: true,
  endsAt: new Date(2026, 11, 21, 18, 30).toISOString(),
  kind: 'trial',
  store: 'app store',
  renews: true,
  hadTrial: true,
}

const phone = (permission: Permission = 'granted') => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  let scheduled: Reminder | undefined
  let pages = 0
  const notifier: Notifier = {
    place: () => 'background',
    permission: async () => permission,
    ask: () => {},
    post: async () => 'posted',
    dismiss: async () => {},
    remind: async () => {},
    remindOfTrial: async (reminder) => {
      scheduled = reminder
    },
    silence: async () => {},
  }
  /** An Update brings this Entitlement, and what is scheduled after it. */
  return async (
    entitlement: Entitlement,
    now = NOW,
    coachSettings: CoachSettings = DEFAULT_COACH_SETTINGS
  ) => {
    await runUpdate({
      db,
      fetchPage: async () => ({
        ok: true,
        data: {
          activities: { changed: [], removed: [] },
          entitlement,
          coachSettings,
          cursor: `cursor-${(pages += 1)}`,
          hasMore: false,
        },
      }),
    })
    await scheduleTrialReminder(db, notifier, async () => '€129.99 a year', now)
    return scheduled
  }
}

describe('the reminder that the trial is ending', () => {
  it('comes three days before, with the date and the price', async () => {
    const reminder = await phone()(trial)
    expect(reminder?.at).toEqual(new Date(2026, 11, 18, 18, 30))
    expect(reminder?.title).toContain('21 December')
    expect(reminder?.body).toContain('€129.99 a year')
  })

  it('does not come once the trial is cancelled', async () => {
    const update = phone()
    expect(await update(trial)).toBeDefined()
    expect(await update({ ...trial, renews: false })).toBeUndefined()
  })

  it('does not come once the trial has become a paid subscription', async () => {
    expect(await phone()({ ...trial, kind: 'paid' })).toBeUndefined()
  })

  it('is not scheduled again after it came', async () => {
    expect(await phone()(trial, new Date(2026, 11, 18, 18, 31))).toBeUndefined()
  })

  it('is not scheduled without permission to notify', async () => {
    expect(await phone('denied')(trial)).toBeUndefined()
  })

  it.each([
    ['before quiet hours that begin that evening', '18:00', '07:00', [17, 59]],
    ['after quiet hours that end that day', '22:00', '19:00', [19, 0]],
    ['after quiet hours that begin at midnight', '00:00', '19:00', [19, 0]],
  ] as const)(
    'comes %s, still a full day before the last to cancel',
    async (_, from, until, at) => {
      const settings = {
        ...DEFAULT_COACH_SETTINGS,
        quietHours: true,
        quietFrom: from,
        quietUntil: until,
      } as const
      const reminder = await phone()(trial, NOW, settings)
      expect(reminder?.at).toEqual(new Date(2026, 11, 18, ...at))
    }
  )
})
