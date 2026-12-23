import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Command, CommandAnswer, CommandAnswers } from '@repo/contracts'
import Database from 'better-sqlite3'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import { addCommand, readOutbox, sendWaiting } from './outbox'

// The same migrations the app runs, against a file, so a test can close the app and open it again.
const openDatabase = (file = ':memory:') => {
  const client = new Database(file)
  const db = drizzle({ client })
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

const serverError = async (): Promise<ApiResult<CommandAnswers>> => ({
  ok: false,
  reason: 'failed',
})

const rejected = async (): Promise<ApiResult<CommandAnswers>> => ({
  ok: false,
  reason: 'rejected',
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
    expect(left(after.db)).toEqual([{ id: commandId(1), status: 'accepted' }])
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

  it('says what time this phone has as it sends, not when the change was made', async () => {
    const { db } = openDatabase()
    add(db, 1)
    const { post } = api()
    let clock: Date | undefined

    const before = Date.now()
    await sendWaiting({
      db,
      post: (commands, sentAt) => {
        clock = sentAt
        return post(commands)
      },
    })

    expect(clock?.getTime()).toBeGreaterThanOrEqual(before)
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

  it('sends again later, and never calls it stuck, when the phone cannot store the answers', async () => {
    const { db } = openDatabase()
    add(db, 1)
    const { post, sent } = api()
    db.run(
      sql`create trigger full before update on outbox begin select raise(abort, 'full'); end`
    )
    expect(await sendWaiting({ db, post })).toEqual({
      ok: false,
      reason: 'failed',
    })
    db.run(sql`drop trigger full`)

    expect(await sendWaiting({ db, post })).toEqual({ ok: true })
    expect(sent).toEqual([[commandId(1)], [commandId(1)]])
    expect(left(db)).toEqual([{ id: commandId(1), status: 'accepted' }])
  })

  it('shows the first Command as stuck after 5 failed sends, never counting no signal', async () => {
    const { db } = openDatabase()
    for (const n of [1, 2]) add(db, n)

    for (let n = 0; n < 10; n++) await sendWaiting({ db, post: offline })
    for (let n = 0; n < 4; n++) await sendWaiting({ db, post: serverError })
    const before = readOutbox(db)
    await sendWaiting({ db, post: serverError })

    expect(before).toMatchObject({ waiting: 2, stuck: null })
    expect(readOutbox(db)).toMatchObject({ waiting: 1, stuck: commandId(1) })
  })

  it('shows the Command that failed in a batch as stuck, not the ones answered before it', async () => {
    const { db } = openDatabase()
    for (const n of [1, 2]) add(db, n)
    const { post } = api((command) =>
      command.id === commandId(2)
        ? 'fail'
        : { id: command.id, status: 'accepted' }
    )

    for (let n = 0; n < 5; n++) await sendWaiting({ db, post })

    expect(readOutbox(db)).toMatchObject({ waiting: 0, stuck: commandId(2) })
  })

  it('leaves the tracking choice the app saved on its own out of the changes waiting, even when it is stuck', async () => {
    const { db } = openDatabase()
    addCommand(db, {
      id: commandId(1),
      name: 'setTrackingChoice',
      payload: { choice: 'denied' },
      createdAt: new Date('2026-12-07T09:30:00Z'),
    })
    add(db, 2)
    const before = readOutbox(db)

    await sendWaiting({ db, post: rejected })

    expect(before).toMatchObject({ waiting: 1, stuck: null })
    expect(readOutbox(db)).toMatchObject({ waiting: 1, stuck: commandId(1) })
  })

  it('shows the first Command as stuck at once when TrainWise rejects the request', async () => {
    const { db } = openDatabase()
    add(db, 1)

    await sendWaiting({ db, post: rejected })

    expect(readOutbox(db)).toMatchObject({ waiting: 0, stuck: commandId(1) })
  })
})
