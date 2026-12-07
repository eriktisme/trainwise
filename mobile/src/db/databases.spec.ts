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
  const databases = phoneDatabases<PhoneDatabase>(
    (name) => {
      const client = new Database(join(folder, name))
      const db = drizzle({ client })
      migrate(db, {
        migrationsFolder: new URL('./migrations', import.meta.url).pathname,
      })
      return { db, ready: Promise.resolve(), close: () => client.close() }
    },
    (name) => rmSync(join(folder, name))
  )
  return {
    databases,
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
})
