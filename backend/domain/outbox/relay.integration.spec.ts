import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { connect, type Connection } from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import { type QueuedMessage, relayWaiting } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

let ownerUrl: string
let first: Connection
let second: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  const jobsUrl = localJobsUrl(environment.services.postgres?.address ?? '')
  first = await connect(jobsUrl)
  second = await connect(jobsUrl)
})

afterAll(async () => {
  await first.close()
  await second.close()
})

const idsOf = (batches: (readonly QueuedMessage[])[]): string[] =>
  batches.flat().map((message) => message.id)

describe('two relays at once', () => {
  it('send each message once', async () => {
    const recorded = [uuidv7(), uuidv7(), uuidv7()]
    for (const id of recorded)
      await asOwner(
        ownerUrl,
        `insert into outbox.messages (id, athlete_id, type, payload) values ($1, $2, 'noop', '{}')`,
        [id, uuidv7()]
      )
    const sentByFirst: (readonly QueuedMessage[])[] = []
    const sentBySecond: (readonly QueuedMessage[])[] = []

    // The second relay runs to its end while the first is sending.
    await relayWaiting(first, async (batch) => {
      sentByFirst.push(batch)
      await relayWaiting(second, async (overlapping) => {
        sentBySecond.push(overlapping)
      })
    })

    expect(idsOf(sentByFirst)).toEqual(recorded)
    expect(idsOf(sentBySecond)).toEqual([])
  })
})
