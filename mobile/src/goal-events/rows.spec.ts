import type {
  Command,
  CommandAnswers,
  CommandName,
  CommandPayload,
  GoalEvent,
  UpdatePage,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { fromRow, readGoalEvents } from './rows'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const HALF = '0193a1b2-0000-7000-8000-0000000000a1'
const FONDO = '0193a1b2-0000-7000-8000-0000000000a2'

const half: GoalEvent = {
  id: HALF,
  name: 'Autumn half marathon',
  date: '2027-10-04',
  sport: 'running',
  distanceMeters: 21_100,
  climbingMeters: null,
  courseType: null,
  priority: 'B',
  minimumTarget: { kind: 'time', seconds: 6300 },
  stretchTarget: { kind: 'time', seconds: 6000 },
}

const fondo: GoalEvent = {
  id: FONDO,
  name: 'Gran fondo',
  date: '2027-05-20',
  sport: 'cycling',
  distanceMeters: 160_000,
  climbingMeters: null,
  courseType: null,
  priority: 'A',
  minimumTarget: { kind: 'finish' },
  stretchTarget: null,
}

let made = 0
/** Saves a change as a screen does, with the app's own applies. */
const save = <N extends CommandName>(
  db: PhoneDatabase,
  name: N,
  payload: CommandPayload<N>
): string => {
  made += 1
  const id = `0193a1b2-0000-7000-8000-${String(made).padStart(12, '0')}`
  saveCommand(db, { id, name, payload, createdAt: new Date() })
  return id
}

const shown = (db: PhoneDatabase) => readGoalEvents(db).map(fromRow)

const answer =
  (refused: readonly string[]) =>
  async (commands: readonly Command[]): Promise<ApiResult<CommandAnswers>> => ({
    ok: true,
    data: {
      answers: commands.map(({ id }) =>
        refused.includes(id)
          ? {
              id,
              status: 'refused' as const,
              reason: 'goal event in the past',
              message: 'That date has already passed.',
            }
          : { id, status: 'accepted' as const }
      ),
    },
  })

const update = (db: PhoneDatabase, goalEvents: UpdatePage['goalEvents']) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        goalEvents,
        cursor: `cursor-${made}`,
        hasMore: false,
      },
    }),
  })

describe('Goal Events on the phone', () => {
  it('shows an added Goal Event at once, before it is sent', () => {
    const db = openDatabase()

    save(db, 'addGoalEvent', half)

    expect(shown(db)).toEqual([half])
  })

  it('shows a change at once, and keeps it on top of an Update that has not seen it', async () => {
    const db = openDatabase()
    await update(db, [half])
    save(db, 'changeGoalEvent', { ...half, priority: 'A' })

    await update(db, [half])

    expect(shown(db)).toEqual([{ ...half, priority: 'A' }])
  })

  it('leaves the Goal Events alone when an Update page has none, as from an older API', async () => {
    const db = openDatabase()
    await update(db, [half])

    await update(db, undefined)

    expect(shown(db)).toEqual([half])
  })

  it('rolls a refused change back to what TrainWise has', async () => {
    const db = openDatabase()
    await update(db, [half])
    const change = save(db, 'changeGoalEvent', { ...half, date: '2027-01-01' })

    await sendWaiting({ db, post: answer([change]) })

    expect(shown(db)).toEqual([half])
  })

  it('takes a refused add off the screen', async () => {
    const db = openDatabase()
    await update(db, [fondo])
    const add = save(db, 'addGoalEvent', half)

    await sendWaiting({ db, post: answer([add]) })

    expect(shown(db)).toEqual([fondo])
  })

  it('takes a removed Goal Event off the screen at once, and keeps it off until TrainWise confirms', async () => {
    const db = openDatabase()
    await update(db, [fondo, half])

    save(db, 'removeGoalEvent', { id: HALF })
    const removed = shown(db)
    await update(db, [fondo, half])

    expect(removed).toEqual([fondo])
    expect(shown(db)).toEqual([fondo])
  })

  it('brings every Goal Event back to a fresh phone, soonest first, and drops one the next Update leaves out', async () => {
    const db = openDatabase()

    await update(db, [half, fondo])
    const fresh = shown(db)
    await update(db, [fondo])

    expect(fresh).toEqual([fondo, half])
    expect(shown(db)).toEqual([fondo])
  })
})
