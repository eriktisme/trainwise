import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { COMMAND_APPLIES } from '@/outbox/commands'
import { saveCommand } from '@/outbox/outbox'
import { rebuild } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

import { replaceConversations } from './conversations'
import { readConversation, startTurn } from './rows'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const CONVERSATION = '0193a1b2-0000-7000-8000-000000000001'

const withTwoMessages = () => {
  const db = openDatabase()
  for (const [id, askedAt] of [
    ['t1', new Date('2026-12-14T08:00:00Z')],
    ['t2', new Date('2026-12-14T08:05:00Z')],
  ] as const)
    startTurn(db, {
      id,
      conversationId: CONVERSATION,
      question: 'How was my week?',
      askedAt,
    })
  return db
}

describe('deleting a Conversation', () => {
  it('erases its messages on this phone at once, and they stay gone however often the outbox is applied again', () => {
    const db = withTwoMessages()

    saveCommand(db, {
      id: '0193a1b2-0000-7000-8000-000000000101',
      name: 'deleteConversation',
      payload: { id: CONVERSATION },
      createdAt: new Date(),
    })
    // As an Update does while the delete waits to be sent.
    db.transaction((tx) => rebuild(tx, COMMAND_APPLIES))

    expect(readConversation(db, CONVERSATION)).toEqual([])
  })

  it('erases what this phone has of one another phone deleted, up to when it was deleted', () => {
    const db = withTwoMessages()

    replaceConversations(db, [
      {
        id: CONVERSATION,
        pinnedAt: null,
        archivedAt: null,
        deletedAt: '2026-12-14T08:01:00.000Z',
      },
    ])

    expect(readConversation(db, CONVERSATION).map(({ id }) => id)).toEqual([
      't2',
    ])
  })
})
