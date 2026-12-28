import { type Activity, DEFAULT_COACH_SETTINGS } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { expect, it } from 'vitest'

import { type PhoneDatabase, runUpdate } from '@/update/update'

import type { Notice } from './notice'
import { tellOfQuestions } from './questions'

const RUN = '0193a1b2-0000-7000-8000-000000000002'

const run: Activity = {
  id: RUN,
  sport: 'running',
  name: 'Easy run',
  startedAt: '2026-12-10T07:05:00Z',
  durationSeconds: 1930,
  distanceMeters: 5400,
  question: { reasons: ['cut-short'], expiresOn: '2026-12-13', answer: null },
}

let pages = 0
const update = (
  db: PhoneDatabase,
  activity: Activity,
  coachSettings = DEFAULT_COACH_SETTINGS
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [activity], removed: [] },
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

const phone = () => {
  const posted: Notice[] = []
  const dismissed: string[] = []
  const notifier = {
    place: () => 'background' as const,
    permission: async () => 'granted' as const,
    ask: () => undefined,
    post: async (notice: Notice) => {
      posted.push(notice)
      return `notification-${notice.id}`
    },
    dismiss: async (notificationId: string) => {
      dismissed.push(notificationId)
    },
    remind: async () => {},
    remindOfTrial: async () => {},
    silence: async () => {},
  }
  return { posted, dismissed, notifier }
}

const now = new Date('2026-12-11T08:00:00Z')

it('notifies once of a question that waits, opening its Activity, and takes it away once answered on any phone', async () => {
  const db = openDatabase()
  const { posted, dismissed, notifier } = phone()

  await update(db, run)
  await tellOfQuestions(db, notifier, now)
  await tellOfQuestions(db, notifier, now)
  expect(posted.map(({ url }) => url)).toEqual([`/activity/${RUN}`])

  // Answered on another phone, it comes back answered with the next Update.
  await update(db, {
    ...run,
    question: { ...run.question!, answer: 'too-tired' },
  })
  await tellOfQuestions(db, notifier, now)
  expect(dismissed).toEqual([`notification-${RUN}`])
  expect(posted).toHaveLength(1)
})

it('counts a question that waits while the Athlete turned questions off as told, so turning them on never brings it', async () => {
  const db = openDatabase()
  const { posted, notifier } = phone()
  await update(db, run, { ...DEFAULT_COACH_SETTINGS, notifyQuestions: false })
  await tellOfQuestions(db, notifier, now)

  await update(db, run)
  await tellOfQuestions(db, notifier, now)

  expect(posted).toEqual([])
})
