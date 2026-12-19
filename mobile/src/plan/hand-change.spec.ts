import type {
  PlannedWorkout,
  SeasonPlanVersion,
  WorkoutOptions,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { readOutbox, saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { readMoveFacts } from './hand-change'
import { moveView } from './move'
import { readSeasonPlans } from './rows'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

// Its Week and the next, Monday 14 December 2026 to Sunday 27 December, seen from that Monday.
const TODAY = '2026-12-14'
const id = (n: number) =>
  `0193a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`
const TEMPO = id(1)
const EASY = id(2)
const LONG = id(3)
const NEXT_EASY = id(4)

const workout = (
  workoutId: string,
  date: string,
  kind: string
): PlannedWorkout => ({
  id: workoutId,
  date,
  sport: 'running',
  kind,
  template:
    kind === 'hard' ? 'tempo-run' : kind === 'long' ? 'long-run' : 'easy-run',
  minutes: 60,
  trainingLoad: 60,
  goalEventId: null,
  intervals: null,
  zone: null,
})

const current: SeasonPlanVersion = {
  id: id(100),
  basedOnId: null,
  draftedAt: '2026-12-01T08:00:00Z',
  approvedAt: '2026-12-02T08:00:00Z',
  startsOn: '2026-12-07',
  phases: [
    {
      kind: 'base',
      startsOn: '2026-12-07',
      endsOn: '2026-12-27',
      weeks: [
        {
          startsOn: '2026-12-14',
          kind: 'build',
          trainingLoad: 180,
          minutes: 180,
          workouts: [
            workout(TEMPO, '2026-12-15', 'hard'),
            workout(EASY, '2026-12-17', 'easy'),
            workout(LONG, '2026-12-20', 'long'),
          ],
        },
        {
          startsOn: '2026-12-21',
          kind: 'build',
          trainingLoad: 60,
          minutes: 60,
          workouts: [workout(NEXT_EASY, '2026-12-23', 'easy')],
        },
      ],
    },
  ],
}

const move = (date: string, breaks: { code: string; date: string }[] = []) => ({
  kind: 'move',
  date,
  swapWith: null,
  minutes: 60,
  trainingLoad: 60,
  weekTrainingLoad: 180,
  weekMinutes: 180,
  breaks,
})

// Tuesday's tempo may go to Wednesday; Thursday is too near the long run's day before it would be refused.
const OPTIONS: WorkoutOptions[] = [
  {
    workoutId: TEMPO,
    options: [
      move('2026-12-16'),
      move('2026-12-19', [{ code: 'hard-days-together', date: '2026-12-19' }]),
    ],
  },
  { workoutId: EASY, options: [move('2026-12-18')] },
  { workoutId: NEXT_EASY, options: [move('2026-12-24')] },
]

const update = (db: PhoneDatabase, now: Date) =>
  runUpdate({
    db,
    now: () => now,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        seasonPlans: { current, draft: null },
        proposals: [],
        workoutOptions: OPTIONS,
        cursor: 'cursor',
        hasMore: false,
      },
    }),
  })

const view = (db: PhoneDatabase, workoutId: string, today = TODAY) => {
  const facts = readMoveFacts(db, workoutId, today, new Set())
  if (facts === undefined) throw new Error(`no Workout ${workoutId}`)
  return moveView(facts)
}

const dayOfWorkout = (db: PhoneDatabase, workoutId: string) =>
  readSeasonPlans(db)
    .current?.phases.flatMap((phase) => phase.weeks)
    .flatMap((week) => week.workouts)
    .find((each) => each.id === workoutId)?.date

const moveTempo = (db: PhoneDatabase, changeId = id(200)) => {
  saveCommand(db, {
    id: changeId,
    name: 'applyWorkoutOption',
    payload: {
      changeId,
      workoutId: TEMPO,
      kind: 'move',
      date: '2026-12-16',
      swapWith: null,
    },
    createdAt: new Date(),
  })
  return changeId
}

describe('a Workout moved by hand on the phone', () => {
  it('moves at once without signal, and goes back when TrainWise refuses it, with Home naming the rule', async () => {
    const db = openDatabase()
    await update(db, new Date('2026-12-14T08:00:00'))

    const change = moveTempo(db)
    const moved = dayOfWorkout(db, TEMPO)
    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id: each }) => ({
            id: each,
            status: 'refused',
            reason: 'change not made',
            message:
              'Your plan changed since, so this change was put back. Wednesday is one of your rest days.',
          })),
        },
      }),
    })

    expect(moved).toBe('2026-12-16')
    expect(dayOfWorkout(db, TEMPO)).toBe('2026-12-15')
    expect(readOutbox(db).refused).toEqual([
      {
        id: change,
        message: expect.stringContaining('Wednesday is one of your rest days.'),
      },
    ])
  })

  it('locks the Workouts the move could affect until an Update, while one in another Week still moves, and moving back always works', async () => {
    const db = openDatabase()
    await update(db, new Date('2026-12-14T08:00:00'))

    moveTempo(db)

    expect(view(db, EASY).state).toBe('locked')
    expect(view(db, NEXT_EASY).state).toBe('open')
    const back = view(db, TEMPO).days.find(({ day }) => day === '2026-12-15')
    expect(back).toMatchObject({ state: 'back', undo: id(200) })
  })

  it('shows refused days with their reason, and does not use days checked on an earlier day', async () => {
    const db = openDatabase()
    await update(db, new Date('2026-12-13T08:00:00'))
    const stale = view(db, TEMPO)
    await update(db, new Date('2026-12-14T08:00:00'))
    const fresh = view(db, TEMPO)

    expect(stale.state).toBe('stale')
    expect(stale.days.some(({ state }) => state === 'allowed')).toBe(false)
    expect(fresh.state).toBe('open')
    const day = (date: string) =>
      fresh.days.find(({ day: each }) => each === date)
    expect(day('2026-12-16')?.state).toBe('allowed')
    expect(day('2026-12-19')).toMatchObject({
      state: 'refused',
      line: 'No hard session next to another hard or long day',
    })
  })
})
