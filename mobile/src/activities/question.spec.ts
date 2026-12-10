import type { Activity, ActivityQuestion } from '@repo/contracts'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import * as schema from '@/db/schema'
import { readOutbox, saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import type { Comparison } from './compare'
import { forgetClosedAnswers, gapOf, newestWaiting } from './question'

const RUN = '0193a1b2-0000-7000-8000-000000000002'
const PAIN = '0193a1b2-0000-7000-8000-000000000003'

const asked: ActivityQuestion = {
  reasons: ['cut-short'],
  expiresOn: '2026-12-13',
  answer: null,
}

const comparison = (time: { planned: number; done: number }): Comparison => ({
  completion: 'partly-completed',
  time: { ...time, verdict: 'under' },
  trainingLoad: null,
  steps: null,
})

describe('the question about an Activity', () => {
  it('names the measured gap in plain words', () => {
    expect(
      gapOf(asked, comparison({ planned: 2700, done: 1930 }), 'running')
    ).toBe('It ended at 32 of 45 minutes.')
    expect(
      gapOf(
        { ...asked, reasons: ['stopped'] },
        {
          ...comparison({ planned: 2700, done: 2000 }),
          steps: (['work', 'recovery', 'work', 'work'] as const).map(
            (kind, index) => ({
              kind,
              time:
                index === 3
                  ? null
                  : { planned: 300, done: 300, verdict: 'on-target' as const },
              pace: null,
              power: null,
              heartRate: null,
              trainingLoad: null,
            })
          ),
        },
        'running'
      )
    ).toBe('It stopped after 2 of 3 repeats.')
  })

  it('asks on Home about the newest one still waiting, never one answered or past its last day', () => {
    const activities = [
      { id: 'answered', question: { ...asked, answer: 'too-tired' as const } },
      { id: 'none', question: null },
      { id: 'waiting', question: asked },
      { id: 'older', question: asked },
    ]

    expect(newestWaiting(activities, '2026-12-13')?.id).toBe('waiting')
    expect(newestWaiting(activities, '2026-12-14')).toBeUndefined()
  })
})

const run: Activity = {
  id: RUN,
  sport: 'running',
  name: 'Easy run',
  startedAt: '2026-12-10T07:05:00Z',
  durationSeconds: 1930,
  distanceMeters: 5400,
  question: asked,
}

const openWithRun = async (): Promise<PhoneDatabase> => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  await runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [run], removed: [] },
        cursor: 'c1',
        hasMore: false,
      },
    }),
  })
  return db
}

const answerShown = (db: PhoneDatabase) =>
  db
    .select({ question: schema.activities.question })
    .from(schema.activities)
    .where(eq(schema.activities.id, RUN))
    .get()?.question?.answer

describe('answering it', () => {
  it('shows at once with no signal, and "it hurt" keeps the pain for the advice', async () => {
    const db = await openWithRun()

    saveCommand(db, {
      id: '0193a1b2-0000-7000-8000-333333333331',
      name: 'answerActivityQuestion',
      payload: {
        activityId: RUN,
        answer: 'it-hurt',
        pain: {
          id: PAIN,
          area: 'knee',
          severity: 'mild',
          changesMovement: false,
        },
      },
      createdAt: new Date(),
    })

    expect(answerShown(db)).toBe('it-hurt')
    expect(db.select().from(schema.painReports).all()).toMatchObject([
      { id: PAIN, area: 'knee' },
    ])
  })

  it('goes back to waiting once TrainWise refuses it as closed, which Home does not list as an error', async () => {
    const db = await openWithRun()
    const id = '0193a1b2-0000-7000-8000-333333333332'
    saveCommand(db, {
      id,
      name: 'answerActivityQuestion',
      payload: { activityId: RUN, answer: 'on-purpose' },
      createdAt: new Date(),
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
              reason: 'question not waiting',
              message:
                'There is no question about this activity to answer any more.',
            },
          ],
        },
      }),
    })

    expect(answerShown(db)).toBeNull()
    expect(readOutbox(db).refused).toEqual([])
    const refusedLeft = () => db.select().from(schema.outbox).all().length
    forgetClosedAnswers(db, asked.expiresOn)
    expect(refusedLeft()).toBe(1)
    forgetClosedAnswers(db, '2026-12-14')
    expect(refusedLeft()).toBe(0)
  })
})
