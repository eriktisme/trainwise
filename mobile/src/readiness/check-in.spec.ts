import type { CheckIn } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import * as schema from '@/db/schema'
import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { comingDaysOf } from '@/pain/report'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { askedOf, checkInToday, isWaiting, readCheckIn } from './check-in'

const TODAY = '2026-12-11'
const PAIN = '0193a1b2-0000-7000-8000-000000000003'

const asked: CheckIn = {
  day: TODAY,
  questions: ['energy', 'soreness'],
  doubts: [
    { part: 'sleep', why: 'off' },
    { part: 'form', why: 'off' },
  ],
  answers: [],
}

let pages = 0
const update = (db: PhoneDatabase, checkIn: CheckIn | null) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        checkIn,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

const openWith = async (checkIn: CheckIn | null): Promise<PhoneDatabase> => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  await update(db, checkIn)
  return db
}

let commands = 0
const answer = (
  db: PhoneDatabase,
  payload: Parameters<typeof saveCommand<'recordCheckIn'>>[1]['payload']
) => {
  const id = `0193a1b2-0000-7000-8000-${String((commands += 1)).padStart(12, '0')}`
  saveCommand(db, { id, name: 'recordCheckIn', payload, createdAt: new Date() })
  return id
}

const shown = (db: PhoneDatabase) => checkInToday(readCheckIn(db), TODAY)

describe('a Check-in', () => {
  it('shows each answer at once with no signal, keeps the others through an Update, and changes one', async () => {
    const db = await openWith(asked)

    answer(db, {
      day: TODAY,
      answers: [{ question: 'energy', answer: 'worse' }],
    })
    expect(isWaiting(shown(db)!)).toBe(true)
    answer(db, {
      day: TODAY,
      answers: [{ question: 'soreness', answer: 'usual' }],
    })
    answer(db, {
      day: TODAY,
      answers: [{ question: 'energy', answer: 'better' }],
    })
    // Worked out again before TrainWise has the answers, so its Check-in still comes unanswered.
    await update(db, { ...asked, doubts: [{ part: 'sleep', why: 'off' }] })

    expect(askedOf(shown(db)!)).toEqual([
      { question: 'energy', answer: 'better' },
      { question: 'soreness', answer: 'usual' },
    ])
    expect(isWaiting(shown(db)!)).toBe(false)
  })

  it('takes away an answer TrainWise refuses, and goes once an Update says nothing is asked', async () => {
    const db = await openWith(asked)
    const id = answer(db, {
      day: TODAY,
      answers: [{ question: 'energy', answer: 'worse' }],
    })

    await sendWaiting({
      db,
      post: async () => ({
        ok: true,
        data: {
          answers: [
            {
              id,
              status: 'refused',
              reason: 'check-in expired',
              message: 'That check-in was for a day that has ended.',
            },
          ],
        },
      }),
    })
    expect(askedOf(shown(db)!)[0]?.answer).toBeNull()

    await update(db, null)
    expect(readCheckIn(db)).toBeUndefined()
  })

  it('keeps soreness that hurts as pain for the advice, waiting for its Proposal', async () => {
    const db = await openWith(asked)
    answer(db, {
      day: TODAY,
      answers: [{ question: 'soreness', answer: 'it-hurts' }],
      pain: {
        id: PAIN,
        area: 'knee',
        severity: 'mild',
        changesMovement: false,
      },
    })

    expect(askedOf(shown(db)!)[1]?.answer).toBe('it-hurts')
    expect(db.select().from(schema.painReports).all()).toMatchObject([
      { id: PAIN, area: 'knee' },
    ])
    expect(
      comingDaysOf({
        painId: PAIN,
        proposals: [],
        outbox: db.select().from(schema.outbox).all(),
        failure: null,
        hasPlan: true,
        planStays: false,
      }).state
    ).toBe('waiting')
  })

  it('shows only today’s, and only the questions the phone has words for', async () => {
    const db = await openWith({
      ...asked,
      questions: ['hunger', 'energy'],
      doubts: [{ part: 'hrv', why: 'off' }],
    })

    expect(checkInToday(readCheckIn(db), '2026-12-12')).toBeUndefined()
    expect(askedOf(shown(db)!).map(({ question }) => question)).toEqual([
      'energy',
    ])

    await update(db, { ...asked, questions: ['hunger'] })
    expect(shown(db)).toBeUndefined()
  })
})
