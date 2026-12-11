import {
  type Command,
  type RecordWellness,
  WELLNESS_BATCH_LIMIT,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { outbox } from '@/db/schema'
import { dismissRefused, sendWaiting } from '@/outbox/outbox'
import { addDays } from '@/plan/days'
import type { PhoneDatabase } from '@/update/update'

import { saveSummaries } from './sending'
import type { Summary } from './summaries'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

let ids = 0
const options = () => ({
  newId: () => `0193a1b2-0000-7000-8000-${String(++ids).padStart(12, '0')}`,
  now: new Date('2026-12-11T09:00:00Z'),
})

// Three measures of 60 days, more than one Command carries.
const history: Summary[] = Array.from({ length: 60 }, (_, n) =>
  addDays('2026-10-30', n)
).flatMap((day) => [
  { day, measure: 'sleep duration' as const, value: 27_000 },
  { day, measure: 'resting heart rate' as const, value: 48 },
  { day, measure: 'hrv sdnn' as const, value: 45 },
])

/** Sends the outbox to an API that accepts everything, or refuses it, and answers what each request carried. */
const send = async (
  db: PhoneDatabase,
  status: 'accepted' | 'refused' = 'accepted'
) => {
  const requests: Command[][] = []
  await sendWaiting({
    db,
    post: async (commands) => {
      requests.push([...commands])
      return {
        ok: true,
        data: {
          answers: commands.map(({ id }) =>
            status === 'accepted'
              ? { id, status }
              : {
                  id,
                  status,
                  reason: 'wellness in the future',
                  message: 'Not yet.',
                }
          ),
        },
      }
    },
  })
  return requests.flat().map(({ id, name, payload }) => ({
    id,
    name,
    payload: payload as RecordWellness,
  }))
}

describe('saveSummaries', () => {
  it('sends a long history in batches the API accepts, oldest day first', async () => {
    const db = openDatabase()

    saveSummaries(db, history, options())

    const sent = await send(db)
    expect(sent.map(({ payload }) => payload.values.length)).toEqual([
      WELLNESS_BATCH_LIMIT,
      history.length - WELLNESS_BATCH_LIMIT,
    ])
    expect(sent.every(({ name }) => name === 'recordWellness')).toBe(true)
    expect(sent[0]?.payload.values[0]?.day).toBe('2026-10-30')
  })

  it('sends again only a day that changed once TrainWise accepted the rest', async () => {
    const db = openDatabase()
    saveSummaries(db, history, options())
    // Waiting to go, so a second read sends none of it again.
    expect(saveSummaries(db, history, options())).toBe(0)
    await send(db)
    // The next Update's last page drops what TrainWise accepted.
    db.delete(outbox).where(eq(outbox.status, 'accepted')).run()

    const changed = history.map((summary) =>
      summary.day === '2026-12-20' && summary.measure === 'sleep duration'
        ? { ...summary, value: 28_000 }
        : summary
    )

    expect(saveSummaries(db, changed, options())).toBe(1)
    expect(saveSummaries(db, changed, options())).toBe(0)
  })

  it('sends a refused batch again once the Athlete dismisses it', async () => {
    const db = openDatabase()
    const today = history.slice(-3)
    saveSummaries(db, today, options())
    const [refused] = await send(db, 'refused')

    expect(saveSummaries(db, today, options())).toBe(0)
    dismissRefused(db, refused?.id ?? '')
    expect(saveSummaries(db, today, options())).toBe(3)
  })
})
