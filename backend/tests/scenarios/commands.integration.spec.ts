import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  Athlete,
  type Command,
  CommandAnswers,
  type CommandAnswer,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const api = (path: string) => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  return `${url}${path}`
}

const noop = (outcome: 'accept' | 'refuse' | 'fail', id = uuidv7()) =>
  ({
    id,
    name: 'noop',
    payload: { outcome },
    createdAt: new Date().toISOString(),
  }) satisfies Command

const send = async (
  userId: string,
  commands: readonly Command[]
): Promise<CommandAnswer[]> => {
  const response = await fetch(api('/v1/commands'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ commands }),
  })
  expect(response.status).toBe(200)
  return CommandAnswers.parse(await response.json()).answers
}

// The noop Command records one outbox message each time it is accepted, which only the owner can read.
const messagesOf = async (userId: string): Promise<number> => {
  const response = await fetch(api('/v1/me'), {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  const { id } = Athlete.parse(await response.json())
  const [row] = await asOwner(
    ownerUrl,
    'select count(*)::int as count from outbox.messages where athlete_id = $1',
    [id]
  )
  return Number(row?.count)
}

describe('a Command', () => {
  it('sent twice, even at once, changes things once and gets the same answer', async () => {
    const user = 'user_commands_twice'
    const first = noop('accept')
    const second = noop('accept')

    const once = await send(user, [first])
    const again = await send(user, [first])
    const atOnce = await Promise.all([
      send(user, [second]),
      send(user, [second]),
    ])

    expect(again).toEqual(once)
    expect(atOnce[0]).toEqual(atOnce[1])
    expect([...once, ...atOnce[0]].map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    expect(await messagesOf(user)).toBe(2)
  })

  it('refused comes back with its reason, and leaves nothing it wrote', async () => {
    const user = 'user_commands_refused'
    const refusal = noop('refuse')

    const answers = await send(user, [refusal])

    expect(answers).toEqual([
      {
        id: refusal.id,
        status: 'refused',
        reason: 'asked to refuse',
        message: 'TrainWise refused this change, as it asked.',
      },
    ])
    expect(await messagesOf(user)).toBe(0)
  })

  it("is one Athlete's own, so another sending its ID neither sees its answer nor is stopped by it", async () => {
    const refusal = noop('refuse')
    await send('user_commands_owner', [refusal])

    const answers = await send('user_commands_other', [
      noop('accept', refusal.id),
    ])

    expect(answers).toEqual([{ id: refusal.id, status: 'accepted' }])
  })

  it('that fails keeps those before it and stops those after it, so order holds', async () => {
    const user = 'user_commands_order'
    const before = noop('accept')

    const answers = await send(user, [before, noop('fail'), noop('accept')])

    expect(answers).toEqual([{ id: before.id, status: 'accepted' }])
    expect(await messagesOf(user)).toBe(1)
  })

  it('is refused to someone signed out', async () => {
    const response = await fetch(api('/v1/commands'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commands: [noop('accept')] }),
    })

    expect(response.status).toBe(401)
  })
})
