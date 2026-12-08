import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { addCommand, readOutbox } from '@/outbox/outbox'
import type { PhoneDatabase } from '@/update/update'

import { phoneDatabases } from './databases'

// Files in a folder of their own, opened and migrated as the app does on the phone.
const onThisPhone = () => {
  const folder = mkdtempSync(join(tmpdir(), 'phone-'))
  const reported: unknown[] = []
  const databases = phoneDatabases<PhoneDatabase>(
    (name) => {
      const client = new Database(join(folder, name))
      const db = drizzle({ client })
      migrate(db, {
        migrationsFolder: new URL('./migrations', import.meta.url).pathname,
      })
      return { db, ready: Promise.resolve(), close: () => client.close() }
    },
    (name) => rmSync(join(folder, name)),
    (error) => reported.push(error)
  )
  return {
    databases,
    reported,
    onPhone: (name: string) => existsSync(join(folder, name)),
  }
}

const ignore = () => undefined

describe("a person's database", () => {
  it('keeps their waiting changes through signing out and in, and shows them to nobody else', async () => {
    const { databases } = onThisPhone()
    const before = await databases.open('user_a', ignore)
    addCommand(before, {
      id: '0193a1b2-0000-7000-8000-000000000001',
      name: 'noop',
      payload: { outcome: 'accept' },
      createdAt: new Date('2026-12-07T09:30:00Z'),
    })
    let sending = true
    databases.onClose(before, () => {
      sending = false
    })

    databases.close('user_a')
    const after = await databases.open('user_a', ignore)
    const someoneElse = await databases.open('user_b', ignore)

    expect(sending).toBe(false)
    expect(after).not.toBe(before)
    expect(readOutbox(after).waiting).toBe(1)
    expect(readOutbox(someoneElse).waiting).toBe(0)
  })
})

describe('erasing an account', () => {
  it("deletes that person's file from the phone, and only theirs", async () => {
    const { databases, onPhone } = onThisPhone()
    const theirs = await databases.open('user_a', ignore)
    addCommand(theirs, {
      id: '0193a1b2-0000-7000-8000-000000000002',
      name: 'noop',
      payload: { outcome: 'accept' },
      createdAt: new Date('2026-12-07T09:30:00Z'),
    })
    await databases.open('user_b', ignore)

    databases.forget('user_a')
    const reopened = await databases.open('user_a', ignore)

    expect(onPhone('trainwise-user_b.db')).toBe(true)
    expect(readOutbox(reopened).waiting).toBe(0)
  })

  it('stops syncing while the account is erased, keeps the file open, and starts again only once', async () => {
    const { databases } = onThisPhone()
    const db = await databases.open('user_a', ignore)
    let syncing = true
    databases.onClose(db, () => {
      syncing = false
    })

    databases.pause('user_a')
    const outbox = readOutbox(db)
    const first = databases.resume('user_a')
    const second = databases.resume('user_a')

    expect(syncing).toBe(false)
    expect(outbox.waiting).toBe(0)
    expect(first).toBe(db)
    expect(second).toBeUndefined()
  })

  it('reports a file that would not delete, rather than failing the end of erasing', async () => {
    const { databases, reported } = onThisPhone()
    await databases.open('user_a', ignore)
    databases.forget('user_a')

    expect(() => databases.forget('user_a')).not.toThrow()
    expect(reported).toHaveLength(1)
  })
})
