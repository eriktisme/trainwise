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
import {
  discardStuck,
  dismissRefused,
  readOutbox,
  sendWaiting,
} from '@/outbox/outbox'
import { addDays } from '@/plan/days'
import type { PhoneDatabase } from '@/update/update'

import { readDue, saveSummaries } from './sending'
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

// A read due, after one in the background or one opened, ten seconds before an opened read.
const due = (opened: boolean) =>
  readDue({
    last: { at: 0, opened },
    now: 10_000,
    changed: false,
    opened: true,
  })

const refusal = { reason: 'wellness in the future', message: 'Not yet.' }

/** Sends the outbox to an API that accepts or refuses everything, and answers the Commands it was sent. */
const send = async (db: PhoneDatabase, refuse = false) => {
  const sent: Command[] = []
  await sendWaiting({
    db,
    post: async (commands) => {
      sent.push(...commands)
      const answers = commands.map(({ id }) =>
        refuse
          ? { id, status: 'refused' as const, ...refusal }
          : { id, status: 'accepted' as const }
      )
      return { ok: true, data: { answers } }
    },
  })
  return sent
}

describe('saveSummaries', () => {
  it('sends a long history in batches the API accepts', async () => {
    const db = openDatabase()

    saveSummaries(db, history, options())

    const sent = await send(db)
    expect(
      sent.map(({ payload }) => (payload as RecordWellness).values.length)
    ).toEqual([WELLNESS_BATCH_LIMIT, history.length - WELLNESS_BATCH_LIMIT])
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
    const [refused] = await send(db, true)

    expect(saveSummaries(db, today, options())).toBe(0)
    dismissRefused(db, refused?.id ?? '')
    expect(saveSummaries(db, today, options())).toBe(3)
  })

  it('never sends again what the Athlete discarded as stuck, until it changes', async () => {
    const db = openDatabase()
    const today = history.slice(-3)
    saveSummaries(db, today, options())
    await sendWaiting({
      db,
      post: async () => ({ ok: false, reason: 'rejected' }),
    })
    discardStuck(db, readOutbox(db).stuck ?? '')

    expect(saveSummaries(db, today, options())).toBe(0)
    const changed = today.map((summary) => ({ ...summary, value: 1 }))
    expect(saveSummaries(db, changed, options())).toBe(3)
  })

  it('reads again when the Athlete opens the app just after a read in the background', () => {
    expect(due(false)).toBe(true)
    expect(due(true)).toBe(false)
  })
})
