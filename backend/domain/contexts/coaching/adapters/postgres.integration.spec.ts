import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { eraseMessages } from './conversations-postgres'
import { postgresCoachTurns } from './postgres'

// One connection runs one transaction at a time, so each concurrent finish gets its own.
const FINISHING = 8
let connections: Connection[]
let ownerUrl: string

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connections = await Promise.all(
    Array.from({ length: FINISHING }, () => connect(database.workerUrl))
  )
})

afterAll(async () => {
  await Promise.all(connections.map((connection) => connection.close()))
})

const turnsOn = (connection: Connection, userId: string) =>
  postgresCoachTurns((work) =>
    connection.asUser(userId, async (user) => work(await signIn(user)))
  )

const spentOn = async (
  turns: ReturnType<typeof turnsOn>,
  since: Date
): Promise<number> => (await turns.spendSince(since)).spentMicros

it('numbers turns that settle at the same time one after another, so an Update never skips one', async () => {
  const userId = 'user_coach_settles_together'
  const conversationId = uuidv7()
  const ids = Array.from({ length: FINISHING }, () => uuidv7())
  const startedAt = new Date()
  const [first] = connections
  if (first === undefined) throw new Error('No connection is open.')
  for (const id of ids)
    await turnsOn(first, userId).start(
      { id, conversationId, question: 'How is my week?', startedAt },
      new Date(0)
    )

  await Promise.all(
    ids.map((id, index) =>
      turnsOn(connections[index] ?? first, userId).finish(
        { id, startedAt },
        {
          answer: 'Steady.',
          outcome: 'answered',
          messages: [],
          toolCalls: [],
        }
      )
    )
  )

  const rows = await asOwner(
    ownerUrl,
    'select settled_seq from coaching.turns where id = any($1) order by settled_seq',
    [ids]
  )
  expect(rows.map((row) => Number(row.settled_seq))).toEqual(
    ids.map((_, index) => index + 1)
  )
})

it('sends back a Conversation in the order its turns settled, each message as it was written, with when each turn started', async () => {
  const [connection] = connections
  if (connection === undefined) throw new Error('No connection is open.')
  const turns = turnsOn(connection, 'user_coach_settles_late')
  const conversationId = uuidv7()
  const late = uuidv7()
  const newer = uuidv7()
  // A tool's input as the model wrote it, its keys out of the order jsonb would sort them in.
  const reading = [
    { role: 'user', content: 'How did my week go?' },
    {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_1',
          name: 'activities',
          input: { until: '2026-12-13', from: '2026-12-07' },
        },
      ],
    },
  ] as const
  const answered = (messages: readonly object[]) => ({
    answer: 'Steady.',
    outcome: 'answered' as const,
    messages: messages as never,
    toolCalls: [],
  })
  const startedAt = new Date()
  await turns.start(
    { id: late, conversationId, question: 'Late', startedAt },
    new Date(0)
  )
  await turns.start(
    { id: newer, conversationId, question: 'Newer', startedAt },
    new Date(0)
  )

  await turns.finish(
    { id: newer, startedAt },
    answered([{ role: 'user', content: 'Newer' }])
  )
  await turns.finish({ id: late, startedAt }, answered(reading))

  const kept = await turns.history(conversationId)

  expect(JSON.stringify(kept.flatMap((turn) => turn.messages))).toBe(
    JSON.stringify([{ role: 'user', content: 'Newer' }, ...reading])
  )
  expect(kept.map((turn) => turn.startedAt)).toEqual([startedAt, startedAt])
})

// Each order alone, since one finish check could hide the other's absence.
it.each([
  ['after', ['takenOver', 'died']],
  ['before', ['died', 'takenOver']],
] as const)(
  'lets only the request that took a turn over settle it, so a request that seemed to have died changes nothing, finishing %s it',
  async (finishing, order) => {
    const [connection] = connections
    if (connection === undefined) throw new Error('No connection is open.')
    const turns = turnsOn(connection, `user_coach_taken_over_${finishing}`)
    const turn = { id: uuidv7(), conversationId: uuidv7(), question: 'Why?' }
    const starts = {
      died: new Date(Date.now() - 60_000),
      takenOver: new Date(),
    }
    const answers = { died: 'Late.', takenOver: 'Kept.' }
    await turns.start({ ...turn, startedAt: starts.died }, new Date(0))
    await turns.start(
      { ...turn, startedAt: starts.takenOver },
      starts.takenOver
    )

    const rows = []
    for (const request of order) {
      await turns.finish(
        { id: turn.id, startedAt: starts[request] },
        {
          answer: answers[request],
          outcome: 'answered',
          messages: [],
          toolCalls: [],
        }
      )
      rows.push(
        ...(await asOwner(
          ownerUrl,
          'select answer, outcome, settled_seq from coaching.turns where id = $1',
          [turn.id]
        ))
      )
    }

    const settled = { answer: 'Kept.', outcome: 'answered', settled_seq: '1' }
    const unsettled = { answer: '', outcome: null, settled_seq: null }
    expect(rows).toEqual(
      order[0] === 'died' ? [unsettled, settled] : [settled, settled]
    )
  }
)

it('counts what a call holds until its cost replaces it, and keeps what a request that died held when its turn is taken over', async () => {
  const [connection] = connections
  if (connection === undefined) throw new Error('No connection is open.')
  const turns = turnsOn(connection, 'user_coach_holds')
  const turn = { id: uuidv7(), conversationId: uuidv7(), question: 'Why?' }
  const since = new Date(Date.now() - 60 * 60_000)
  await turns.start(
    { ...turn, startedAt: new Date(Date.now() - 60_000) },
    since
  )
  await turns.hold(turn.id, 300)
  const held = await spentOn(turns, since)

  await turns.start({ ...turn, startedAt: new Date() }, new Date())
  const takenOver = await spentOn(turns, since)
  await turns.hold(turn.id, 500)
  await turns.spend(turn.id, 40)

  expect([held, takenOver, await spentOn(turns, since)]).toEqual([
    300, 300, 340,
  ])
})

it('still counts what a deleted Conversation cost against the Spend Cap, and finishes none of its answers', async () => {
  const [connection] = connections
  if (connection === undefined) throw new Error('No connection is open.')
  const userId = 'user_coach_deletes_spent'
  const turns = turnsOn(connection, userId)
  const conversationId = uuidv7()
  const id = uuidv7()
  const startedAt = new Date()
  await turns.start(
    { id, conversationId, question: 'How is my week?', startedAt },
    new Date(0)
  )
  await turns.spend(id, 250_000)

  await connection.asUser(userId, async (user) =>
    eraseMessages(await signIn(user), conversationId, new Date())
  )
  await turns.finish(
    { id, startedAt },
    { answer: 'Steady.', outcome: 'answered', messages: [], toolCalls: [] }
  )

  expect(await spentOn(turns, new Date(0))).toBe(250_000)
  expect(await turns.find(id)).toMatchObject({ question: '', answer: '' })
})
