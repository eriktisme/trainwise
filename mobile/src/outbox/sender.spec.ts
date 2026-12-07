import type { Command, CommandAnswers } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import { addCommand } from './outbox'
import { createSender } from './sender'

const openDatabase = () => {
  const client = new Database(':memory:')
  const db = drizzle({ client, schema })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  const phone: PhoneDatabase = db
  return { db: phone, close: () => client.close() }
}

let made = 0
const add = (db: PhoneDatabase) => {
  made += 1
  addCommand(db, {
    id: `0193a1b2-0000-7000-8000-${String(made).padStart(12, '0')}`,
    name: 'noop',
    payload: { outcome: 'accept' },
    createdAt: new Date('2026-12-07T09:30:00Z'),
  })
}

type Result = ApiResult<CommandAnswers>

const accepted = (commands: readonly Command[]): Result => ({
  ok: true,
  data: { answers: commands.map(({ id }) => ({ id, status: 'accepted' })) },
})

/** A post that answers as `answer` says, or holds each request until `release` is called. */
const api = (answer?: (commands: readonly Command[]) => Result) => {
  const sent: string[][] = []
  const held: (() => void)[] = []
  const post = (commands: readonly Command[]): Promise<Result> => {
    sent.push(commands.map(({ id }) => id))
    if (answer !== undefined) return Promise.resolve(answer(commands))
    return new Promise((resolve) =>
      held.push(() => resolve(accepted(commands)))
    )
  }
  const release = async () => {
    held.splice(0).forEach((resolve) => resolve())
    await vi.advanceTimersByTimeAsync(0)
  }
  return { post, sent, release }
}

const offline = (): Result => ({ ok: false, reason: 'offline' })

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a sender', () => {
  it('sends once when asked twice while a send runs', async () => {
    const { db } = openDatabase()
    add(db)
    const { post, sent, release } = api()
    const sender = createSender({ db, post })

    const first = sender.sendNow()
    const second = sender.sendNow()
    await release()

    expect(await first).toEqual({ ok: true })
    expect(await second).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
  })

  it('sends a change saved during a send in another round straight after it', async () => {
    const { db } = openDatabase()
    add(db)
    const { post, sent, release } = api()
    const sender = createSender({ db, post })

    const sending = sender.sendNow()
    add(db)
    void sender.sendNow()
    await release()
    await release()
    await sending

    expect(sent).toHaveLength(2)
    expect(sent[1]).toHaveLength(1)
    expect(sent[1]).not.toEqual(sent[0])
  })

  it('waits longer after each failure in a row, and starts over once a send works', async () => {
    const { db } = openDatabase()
    add(db)
    let online = false
    const { post, sent } = api((commands) =>
      online ? accepted(commands) : offline()
    )
    const sender = createSender({ db, post })

    await sender.sendNow()
    await vi.advanceTimersByTimeAsync(2_000)
    await vi.advanceTimersByTimeAsync(3_999)
    const beforeFourSeconds = sent.length
    await vi.advanceTimersByTimeAsync(1)
    const afterFourSeconds = sent.length
    online = true
    await vi.advanceTimersByTimeAsync(8_000)
    online = false
    add(db)
    await sender.sendNow()
    await vi.advanceTimersByTimeAsync(2_000)

    expect([beforeFourSeconds, afterFourSeconds]).toEqual([2, 3])
    expect(sent).toHaveLength(6)
  })

  it('does not retry while signed out', async () => {
    const { db } = openDatabase()
    add(db)
    const { post, sent } = api(() => ({ ok: false, reason: 'signed out' }))
    const sender = createSender({ db, post })

    await sender.sendNow()
    await vi.advanceTimersByTimeAsync(10 * 60_000)

    expect(sent).toHaveLength(1)
  })

  it('fires no timer and sends nothing once stopped, even with a send under way', async () => {
    const { db, close } = openDatabase()
    add(db)
    const { post, sent } = api(offline)
    const sender = createSender({ db, post })

    await sender.sendNow()
    sender.stop()
    const timers = vi.getTimerCount()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    const afterTimers = sent.length
    const held = api()
    const holding = createSender({ db, post: held.post })
    const sending = holding.sendNow()
    holding.stop()
    close()
    await held.release()

    expect(timers).toBe(0)
    expect(afterTimers).toBe(1)
    expect(await sending).toEqual({ ok: false, reason: 'signed out' })
    expect(await sender.sendNow()).toEqual({ ok: false, reason: 'signed out' })
    sender.retryLater()
    expect(vi.getTimerCount()).toBe(0)
  })
})
