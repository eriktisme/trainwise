import type { CoachTurn, UpdatePage } from '@repo/contracts'

import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { readNewestTurn } from '@/coach/rows'
import { saveCommand } from '@/outbox/outbox'
import { runUpdate, type PhoneDatabase } from '@/update/update'

import { readReviewInputs } from './rows'
import { workoutReviewViews } from './view'

// The same migrations the app runs on the phone, against SQLite in Node.
const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const RUN = '0193a1b2-0000-7000-8000-0000000000e1'
const NOW = new Date('2026-12-17T09:00:00Z')

const turn = (id: string, outcome: CoachTurn['outcome']): CoachTurn => ({
  id,
  conversationId: '0193a1b2-0000-7000-8000-0000000000c1',
  askedAt: '2026-12-17T08:00:00.000Z',
  question: 'What stood out in this Workout',
  answer: outcome === 'answered' ? 'It was cut short. Keep tomorrow easy.' : '',
  outcome,
  tools: ['activities'],
  proposalIds: [],
  painDrafts: [],
  insightId: null,
  activityId: RUN,
})

const page = (extra: Partial<UpdatePage>): UpdatePage => ({
  activities: {
    changed: [
      {
        id: RUN,
        sport: 'running',
        name: 'Cut-short run',
        startedAt: '2026-12-17T07:00:00.000Z',
        durationSeconds: 2520,
        distanceMeters: 7000,
      },
    ],
    removed: [],
  },
  cursor: 'c1',
  hasMore: false,
  ...extra,
})

const update = (db: PhoneDatabase, data: UpdatePage) =>
  runUpdate({
    db,
    fetchPage: async () => ({ ok: true, data }),
    now: () => NOW,
  })

const waiting = (db: PhoneDatabase) =>
  workoutReviewViews({ ...readReviewInputs(db), today: NOW })
    .filter((review) => review.waiting)
    .map(({ activityId }) => activityId)

describe('Workout Reviews on the phone', () => {
  it('waits until dismissed, and stays dismissed through an Update that came before TrainWise had the change', async () => {
    const db = openDatabase()
    await update(
      db,
      page({ coachTurns: [turn(RUN, 'answered')], workoutReviews: [] })
    )
    expect(waiting(db)).toEqual([RUN])

    saveCommand(db, {
      id: '0193a1b2-0000-7000-8000-0000000000f1',
      name: 'dismissWorkoutReview',
      payload: { activityId: RUN },
      createdAt: NOW,
    })
    expect(waiting(db)).toEqual([])

    await update(db, page({ cursor: 'c2', workoutReviews: [] }))
    expect(waiting(db)).toEqual([])
  })

  it('takes what another phone did from an Update', async () => {
    const db = openDatabase()
    await update(
      db,
      page({
        coachTurns: [turn(RUN, 'answered')],
        workoutReviews: [
          {
            activityId: RUN,
            readAt: '2026-12-17T08:30:00.000Z',
            dismissedAt: null,
          },
        ],
      })
    )
    expect(waiting(db)).toEqual([])
  })

  it('never says the Coach has reached this month’s limit because a review stopped short of it', async () => {
    const db = openDatabase()
    await update(db, page({ coachTurns: [turn(RUN, 'over cap')] }))
    expect(readNewestTurn(db)).toBeUndefined()
  })
})
