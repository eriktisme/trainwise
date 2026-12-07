import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Command, CommandAnswer, CommandAnswers } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import { addCommand, sendWaiting } from './outbox'

// The same migrations the app runs, against a file, so a test can close the app and open it again.
const openDatabase = (file = ':memory:') => {
  const client = new Database(file)
  const db = drizzle({ client, schema })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  const phone: PhoneDatabase = db
  return { db: phone, close: () => client.close() }
}

const commandId = (n: number) =>
  `0193a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`

const add = (db: PhoneDatabase, n: number) =>
  addCommand(db, {
    id: commandId(n),
    name: 'noop',
    payload: { outcome: 'accept' },
    createdAt: new Date('2026-12-07T09:30:00Z'),
  })

type Answer = (command: Command) => CommandAnswer | 'fail'

/** Answers each batch as `answer` says, stopping at a failure as the API does, and records what it was sent. */
const api = (answer: Answer = ({ id }) => ({ id, status: 'accepted' })) => {
  const sent: string[][] = []
  const post = async (
    commands: readonly Command[]
  ): Promise<ApiResult<CommandAnswers>> => {
    sent.push(commands.map(({ id }) => id))
    const answers: CommandAnswer[] = []
    for (const command of commands) {
      const each = answer(command)
      if (each === 'fail') break
      answers.push(each)
    }
    return { ok: true, data: { answers } }
  }
  return { post, sent }
}

const offline = async (): Promise<ApiResult<CommandAnswers>> => ({
  ok: false,
  reason: 'offline',
})

const left = (db: PhoneDatabase) =>
  db
    .select({ id: schema.outbox.id, status: schema.outbox.status })
    .from(schema.outbox)
    .all()

describe('the outbox', () => {
  it('keeps a Command through a restart, and sends it once when back online', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'outbox-')), 'phone.db')
    const before = openDatabase(file)
    add(before.db, 1)
    expect(await sendWaiting({ db: before.db, post: offline })).toEqual({
      ok: false,
      reason: 'offline',
    })
    before.close()

    const after = openDatabase(file)
    const { post, sent } = api()
    await sendWaiting({ db: after.db, post })
    await sendWaiting({ db: after.db, post })

    expect(sent).toEqual([[commandId(1)]])
    expect(left(after.db)).toEqual([])
  })

  it('sends Commands in the order they were made, batch after batch', async () => {
    const { db } = openDatabase()
    for (let n = 60; n > 0; n--) add(db, n)
    const { post, sent } = api()

    expect(await sendWaiting({ db, post })).toEqual({ ok: true })

    expect(sent.flat()).toEqual(
      Array.from({ length: 60 }, (_, index) => commandId(60 - index))
    )
    expect(sent.map((batch) => batch.length)).toEqual([50, 10])
  })

  it('keeps what was not answered, and sends it first next time', async () => {
    const { db } = openDatabase()
    for (const n of [1, 2, 3]) add(db, n)
    const failing = api((command) =>
      command.id === commandId(2)
        ? 'fail'
        : { id: command.id, status: 'accepted' }
    )
    const working = api()

    expect(await sendWaiting({ db, post: failing.post })).toEqual({
      ok: false,
      reason: 'failed',
    })
    await sendWaiting({ db, post: working.post })

    expect(failing.sent).toEqual([[commandId(1), commandId(2), commandId(3)]])
    expect(working.sent).toEqual([[commandId(2), commandId(3)]])
  })

  it('keeps a refused Command with its reason, and never sends it again', async () => {
    const { db } = openDatabase()
    add(db, 1)
    const { post, sent } = api(({ id }) => ({
      id,
      status: 'refused',
      reason: 'asked to refuse',
      message: 'TrainWise refused this change.',
    }))

    await sendWaiting({ db, post })
    await sendWaiting({ db, post })

    expect(sent).toEqual([[commandId(1)]])
    expect(
      db
        .select({
          reason: schema.outbox.reason,
          message: schema.outbox.message,
        })
        .from(schema.outbox)
        .all()
    ).toEqual([
      { reason: 'asked to refuse', message: 'TrainWise refused this change.' },
    ])
  })
})
