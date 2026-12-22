import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { localSentry } from '@/tests/sentry'

const RELAY = '0 * * * *'

const sentry = await localSentry()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'intervals', 'console'],
    settings: { sentryDsn: sentry.dsn },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

afterAll(async () => {
  await sentry.close()
})

describe('a message that keeps failing', () => {
  it('is set aside as dead after its retries, and reported to Sentry with why, without its IDs', async () => {
    const id = uuidv7()
    const athleteId = uuidv7()
    // A type no handler knows, as a producer deployed before its handler would leave.
    await asOwner(
      ownerUrl,
      `insert into outbox.messages (id, athlete_id, type, payload) values ($1, $2, 'retired kind', '{}')`,
      [id, athleteId]
    )

    await runCron(environment, RELAY)

    await waitForRows(
      ownerUrl,
      'select id from outbox.messages where dead_at is not null',
      (rows) => rows.length === 1,
      8000
    )
    const sent = await sentry.nextEvent()
    expect(sent.event.exception?.values?.at(-1)?.value).toBe(
      'MessageDeadLettered retired-kind < UnknownMessageType retired-kind'
    )
    expect(sent.raw).not.toContain(id)
    expect(sent.raw).not.toContain(athleteId)
  })
})
