import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  Athlete,
  type Command,
  CommandAnswers,
  type CommandAnswer,
} from '@repo/contracts'
import { Client } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { linesOf, objectiveLine, objectiveLines } from '@/tests/logs'
import { countedBy } from '@/tests/objectives'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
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

const athleteOf = async (userId: string): Promise<string> => {
  const response = await fetch(api('/v1/me'), {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return Athlete.parse(await response.json()).id
}

// The noop Command records one outbox message each time it is accepted, which only the owner can read.
const messagesOf = async (userId: string): Promise<number> => {
  const [row] = await asOwner(
    ownerUrl,
    'select count(*)::int as count from outbox.messages where athlete_id = $1',
    [await athleteOf(userId)]
  )
  return Number(row?.count)
}

describe('a Command', () => {
  it('sent twice changes things once and gets the same answer', async () => {
    const user = 'user_commands_twice'
    const first = noop('accept')

    const once = await send(user, [first])
    const again = await send(user, [first])

    expect(once).toEqual([{ id: first.id, status: 'accepted' }])
    expect(again).toEqual(once)
    expect(await messagesOf(user)).toBe(1)
  })

  it('sent while another send of it is still being handled waits for that answer, and changes nothing more', async () => {
    const user = 'user_commands_at_once'
    const athleteId = await athleteOf(user)
    const second = noop('accept')
    // Stands in for the first send, holding its claim open in a transaction not yet committed.
    const first = new Client({ connectionString: ownerUrl })
    await first.connect()
    await first.query('begin')
    await first.query(
      `insert into sync.handled_commands (athlete_id, command_id, name, outcome) values ($1, $2, 'noop', 'accepted')`,
      [athleteId, second.id]
    )

    const atOnce = send(user, [second])
    const waited = await Promise.race([
      atOnce.then(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 300)),
    ])
    await first.query('commit')
    await first.end()

    expect(waited).toBe(true)
    expect(await atOnce).toEqual([{ id: second.id, status: 'accepted' }])
    expect(await messagesOf(user)).toBe(0)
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
    const athleteId = await athleteOf(user)
    expect(
      await objectiveLine(
        'api',
        'command answered',
        (line) => line.athleteId === athleteId
      )
    ).toMatchObject({
      command: 'noop',
      outcome: 'refused',
      reason: 'asked to refuse',
    })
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
    const athleteId = await athleteOf(user)
    const outcome = (wanted: string) =>
      objectiveLine(
        'api',
        'command answered',
        (line) => line.athleteId === athleteId && line.outcome === wanted
      )
    // Counted apart from its request, which still succeeded.
    expect(await outcome('applied')).toMatchObject({
      command: 'noop',
      count: 3,
    })
    expect(await outcome('failed')).toMatchObject({ command: 'noop', count: 3 })
    expect(
      await objectiveLine(
        'api',
        'request answered',
        (line) => line.athleteId === athleteId && line.route === '/v1/commands'
      )
    ).toMatchObject({ status: 200, synthetic: false })
    expect(
      linesOf('api', 'command answered').filter(
        (line) => line.athleteId === athleteId
      )
    ).toHaveLength(2)
  })

  it('from a Synthetic Athlete is marked as theirs, so what is measured can leave it out', async () => {
    const connection = await connect(workerUrl)
    const added = await connection
      .asUser('user_commands_synthetic', addSyntheticAthlete)
      .finally(() => connection.close())
    if (added.outcome !== 'added') throw new Error('Not added.')

    await send('user_commands_synthetic', [noop('accept')])

    const theirs = (line: Record<string, unknown>) =>
      line.athleteId === added.bound.athleteId
    expect(
      await objectiveLine('api', 'command answered', theirs)
    ).toMatchObject({ synthetic: true })
    expect(
      await objectiveLine('api', 'request answered', theirs)
    ).toMatchObject({ synthetic: true })
  })

  it('is refused to someone signed out, which counts as a request answered and a health check never does', async () => {
    const health = await fetch(api('/health'))
    const response = await fetch(api('/v1/commands'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commands: [noop('accept')] }),
    })

    expect([health.status, response.status]).toEqual([200, 401])
    const refused = await objectiveLine(
      'api',
      'request answered',
      (line) => line.status === 401
    )
    expect(refused).toMatchObject({ route: '/v1/commands' })
    expect(refused).not.toHaveProperty('athleteId')
    expect(
      linesOf('api', 'request answered').map(({ route }) => route)
    ).not.toContain('/health')
  })

  it('named with more than 64 letters, or anything but letters, is turned away', async () => {
    const statusOf = async (name: string) => {
      const response = await fetch(api('/v1/commands'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken('user_commands_names')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ commands: [{ ...noop('accept'), name }] }),
      })
      return response.status
    }

    expect(await statusOf('a'.repeat(65))).toBe(400)
    expect(await statusOf('noop\n')).toBe(400)
    expect(await statusOf('a'.repeat(64))).toBe(200)
  })

  it("are counted as Grafana's objectives count the app staying in step and a change being taken", async () => {
    const since = Date.now()
    const user = 'user_commands_objectives'
    const connection = await connect(workerUrl)
    const added = await connection
      .asUser('user_commands_objectives_synthetic', addSyntheticAthlete)
      .finally(() => connection.close())
    if (added.outcome !== 'added') throw new Error('Not added.')
    const updates = async () =>
      fetch(api('/v1/updates'), {
        headers: { Authorization: `Bearer ${await clerk.sessionToken(user)}` },
      })

    await send(user, [noop('accept'), noop('refuse')])
    await send(user, [noop('accept'), noop('fail')])
    await send('user_commands_objectives_synthetic', [noop('fail')])
    const signedOut = await fetch(api('/v1/commands'), { method: 'POST' })
    // A database that refuses the API's login fails the request with a 500.
    await asOwner(ownerUrl, 'alter role trainwise_worker nologin')
    const fault = await updates().finally(() =>
      asOwner(ownerUrl, 'alter role trainwise_worker login')
    )

    expect([signedOut.status, fault.status]).toEqual([401, 500])
    const made = (line: Record<string, unknown>) =>
      Date.parse(String(line.time)) >= since
    const requests = await objectiveLines('api', 'request answered', made, 5)
    const commands = await objectiveLines('api', 'command answered', made, 5)
    // The 401 and the Synthetic Athlete's are left out, and the failed Command's request still succeeded.
    expect(await countedBy(environment, 'app_in_step', requests)).toEqual({
      good: 2,
      bad: 1,
    })
    expect(await countedBy(environment, 'change_taken', commands)).toEqual({
      good: 3,
      bad: 1,
    })
  })
})
