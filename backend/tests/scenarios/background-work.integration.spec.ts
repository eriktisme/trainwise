import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { recordMessage } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'

const RELAY = '0 * * * *'

let environment: TestEnvironment
let ownerUrl: string
let connection: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
})

afterAll(async () => {
  await connection.close()
})

describe('a message', () => {
  it('reaches its handler once, even when it is delivered twice', async () => {
    await connection.asUser('user_background', async (user) =>
      recordMessage(await signIn(user), { type: 'noop', payload: {} })
    )
    await runCron(environment, RELAY)
    const [first] = await waitForRows(
      ownerUrl,
      'select message_id, handled_at from outbox.handled_messages',
      (rows) => rows.length === 1
    )

    // As if the relay had sent it and then failed before marking it relayed.
    await asOwner(ownerUrl, 'update outbox.messages set relayed_at = null')
    await runCron(environment, RELAY)

    const handled = await waitForRows(
      ownerUrl,
      'select message_id, handled_at, duplicates from outbox.handled_messages',
      (rows) => rows[0]?.duplicates === 1
    )
    expect(handled).toEqual([{ ...first, duplicates: 1 }])
    const dead = await asOwner(
      ownerUrl,
      'select count(*)::int as count from outbox.messages where dead_at is not null'
    )
    expect(dead).toEqual([{ count: 0 }])
  })
})
