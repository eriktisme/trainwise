import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { askCoach } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import { command, sendCommands } from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
})

// As the phone asks, which keeps Coach turns.
const updateOf = async (userId: string) => {
  const response = await fetch(
    `${environment.services.api?.url}/v1/updates?coachTurns=1`,
    {
      headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
    }
  )
  return UpdatePage.parse(await response.json())
}

describe('Pinning, archiving and deleting a Conversation', () => {
  it('tells every phone which are pinned and archived, and erases a deleted one’s messages', async () => {
    const user = 'user_tidies_conversations'
    const [kept, pinned, archived, deleted] = [
      uuidv7(),
      uuidv7(),
      uuidv7(),
      uuidv7(),
    ]
    await Promise.all(
      [kept, pinned, archived, deleted, deleted].map((conversationId) =>
        askCoach(environment, clerk, user, 'How was my week?', {
          conversationId,
        })
      )
    )

    const answers = await sendCommands(environment, clerk, user, [
      command('pinConversation', { id: pinned }),
      command('pinConversation', { id: archived }),
      command('archiveConversation', { id: archived }),
      command('deleteConversation', { id: deleted }),
    ])
    const { conversations = [], coachTurns = [] } = await updateOf(user)
    const stateOf = (id: string) => {
      const state = conversations.find((each) => each.id === id)
      return {
        pinned: state?.pinnedAt != null,
        archived: state?.archivedAt != null,
        deleted: state?.deletedAt != null,
      }
    }

    expect(answers.every(({ status }) => status === 'accepted')).toBe(true)
    expect(conversations.some(({ id }) => id === kept)).toBe(false)
    expect(stateOf(pinned)).toEqual({
      pinned: true,
      archived: false,
      deleted: false,
    })
    // Archiving unpins it.
    expect(stateOf(archived)).toEqual({
      pinned: false,
      archived: true,
      deleted: false,
    })
    expect(stateOf(deleted)).toEqual({
      pinned: false,
      archived: false,
      deleted: true,
    })
    expect(
      [
        ...new Set(coachTurns.map(({ conversationId }) => conversationId)),
      ].sort()
    ).toEqual([kept, pinned, archived].sort())
    expect((await updateOf('user_tidies_nothing')).conversations).toEqual([])
  })
})
