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
