import type { WeeklyReview } from '@repo/contracts'

import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { PhoneDatabase } from '@/update/update'

import {
  markWeeklyReviewOpened,
  readWeeklyReview,
  replaceWeeklyReview,
} from './rows'
import { offeredOnHome } from './view'

// The same migrations the app runs on the phone, against SQLite in Node.
const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const review = (id: string, kept = true): WeeklyReview => ({
  id,
  weekOf: '2026-12-07',
  kept,
  plannedLoad: 455,
  doneLoad: kept ? 412 : 264,
  phase: null,
  wins: [],
  forecasts: [],
  ahead: {
    weekOf: '2026-12-14',
    workoutIds: [],
    hardestDay: null,
    proposalIds: [],
  },
})

const onHome = (db: PhoneDatabase) => {
  const held = readWeeklyReview(db)
  return held !== undefined && offeredOnHome(held, '2026-12-16')
}

describe('the Weekly Review on Home', () => {
  it('is offered until it is opened, stays put through a later Update, and a new review is offered again', () => {
    const db = openDatabase()
    replaceWeeklyReview(db, review('first'))
    expect(onHome(db)).toBe(true)

    markWeeklyReviewOpened(db, 'first', new Date('2026-12-16T07:30:00Z'))
    expect(onHome(db)).toBe(false)

    // The same review, changed by an Update, is still the one opened.
    replaceWeeklyReview(db, review('first', false))
    expect(onHome(db)).toBe(false)

    replaceWeeklyReview(db, review('second'))
    expect(onHome(db)).toBe(true)
  })
})
