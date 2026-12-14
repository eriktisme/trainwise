import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { postgresCoachTurns } from './postgres'

// One connection runs one transaction at a time, so each concurrent finish gets its own.
const FINISHING = 8
let connections: Connection[]
let ownerUrl: string

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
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

it('numbers turns that settle at the same time one after another, so an Update never skips one', async () => {
  const userId = 'user_coach_settles_together'
  const conversationId = uuidv7()
  const ids = Array.from({ length: FINISHING }, () => uuidv7())
  const [first] = connections
  if (first === undefined) throw new Error('No connection is open.')
  for (const id of ids)
    await turnsOn(first, userId).start(
      { id, conversationId, question: 'How is my week?' },
      new Date(0)
    )

  await Promise.all(
    ids.map((id, index) =>
      turnsOn(connections[index] ?? first, userId).finish(id, {
        answer: 'Steady.',
        outcome: 'answered',
        messages: [],
        toolCalls: [],
      })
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

it('sends back a Conversation in the order its turns settled, each message as it was written', async () => {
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
  await turns.start({ id: late, conversationId, question: 'Late' }, new Date(0))
  await turns.start(
    { id: newer, conversationId, question: 'Newer' },
    new Date(0)
  )

  await turns.finish(newer, answered([{ role: 'user', content: 'Newer' }]))
  await turns.finish(late, answered(reading))

  expect(JSON.stringify(await turns.history(conversationId))).toBe(
    JSON.stringify([{ role: 'user', content: 'Newer' }, ...reading])
  )
})
