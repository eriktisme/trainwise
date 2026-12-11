import { type CheckIn, DEFAULT_COACH_SETTINGS } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { expect, it } from 'vitest'

import { type PhoneDatabase, runUpdate } from '@/update/update'

import { tellOfCheckIns } from './check-ins'
import type { Notice, Permission } from './notice'

const now = new Date(2026, 11, 11, 8, 0)

const asked: CheckIn = {
  day: '2026-12-11',
  questions: ['energy'],
  doubts: [{ part: 'sleep', why: 'off' }],
  answers: [],
}

let pages = 0
const update = (
  db: PhoneDatabase,
  checkIn: CheckIn | null,
  coachSettings = DEFAULT_COACH_SETTINGS
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        checkIn,
        coachSettings,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const phone = (permission: Permission = 'granted') => {
  const posted: { notice: Notice; at: Date | null }[] = []
  const dismissed: string[] = []
  const notifier = {
    place: () => 'background' as const,
    permission: async () => permission,
    ask: () => undefined,
    post: async (notice: Notice, at: Date | null) => {
      posted.push({ notice, at })
      return `notification-${notice.id}`
    },
    dismiss: async (notificationId: string) => {
      dismissed.push(notificationId)
    },
    remind: async () => {},
    silence: async () => {},
  }
  return { posted, dismissed, notifier }
}

it('notifies once of a Check-in that waits, opening Home, and takes it away once answered on any phone', async () => {
  const db = openDatabase()
  const { posted, dismissed, notifier } = phone()

  await update(db, asked)
  await tellOfCheckIns(db, notifier, now, true)
  await tellOfCheckIns(db, notifier, now, true)
  expect(posted.map(({ notice }) => notice.url)).toEqual(['/'])

  await update(db, {
    ...asked,
    answers: [{ question: 'energy', answer: 'worse' }],
  })
  await tellOfCheckIns(db, notifier, now, true)
  expect(dismissed).toEqual(['notification-2026-12-11'])
})

it('holds it until quiet hours end, and posts nothing with Check-ins turned off, where Readiness does not show, or when notifying is denied', async () => {
  const quietly = async (at: Date) => {
    const quiet = phone()
    const db = openDatabase()
    await update(db, asked, {
      ...DEFAULT_COACH_SETTINGS,
      quietHours: true,
      quietFrom: '22:00',
      quietUntil: '09:00',
    })
    await tellOfCheckIns(db, quiet.notifier, at, true)
    return quiet.posted.map(({ at: when }) => when)
  }
  expect(await quietly(now)).toEqual([new Date(2026, 11, 11, 9, 0)])
  // Quiet hours ending after the Check-in's day would bring it once it can no longer be answered.
  expect(await quietly(new Date(2026, 11, 11, 23, 0))).toEqual([])

  const hidden = phone()
  const denied = phone('denied')
  const other = openDatabase()
  await update(other, asked)
  await tellOfCheckIns(other, hidden.notifier, now, false)
  await tellOfCheckIns(other, denied.notifier, now, true)
  const off = phone()
  const turnedOff = openDatabase()
  await update(turnedOff, asked, {
    ...DEFAULT_COACH_SETTINGS,
    notifyCheckIns: false,
  })
  await tellOfCheckIns(turnedOff, off.notifier, now, true)
  expect([...hidden.posted, ...denied.posted, ...off.posted]).toEqual([])
})
