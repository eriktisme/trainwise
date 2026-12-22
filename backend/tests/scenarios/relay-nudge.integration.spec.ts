import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { localSentry } from '@/tests/sentry'

const RELAY = '0 * * * *'

const clerk = await localClerk()
const sentry = await localSentry()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals', 'console'],
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      sentryDsn: sentry.dsn,
    },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

afterAll(async () => {
  await sentry.close()
})

const recordThroughTheApi = async (userId: string): Promise<number> => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  const response = await fetch(`${url}/v1/noop`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return response.status
}

describe('a message recorded through the API', () => {
  it('reaches its handler without waiting for a Cron Trigger', async () => {
    const status = await recordThroughTheApi('user_nudged')

    expect(status).toBe(202)
    await waitForRows(
      ownerUrl,
      'select message_id from outbox.handled_messages',
      (rows) => rows.length === 1
    )
  })

  it('waits for the hourly relay when the nudge fails, and the failure is reported', async () => {
    await asOwner(
      ownerUrl,
      'revoke select on outbox.messages from trainwise_relay'
    )
    let status: number
    try {
      status = await recordThroughTheApi('user_not_nudged')
      const reported = await sentry.nextEvent()
      expect(reported.event.transaction).toBe('relay nudge')
    } finally {
      await asOwner(
        ownerUrl,
        'grant select on outbox.messages to trainwise_relay'
      )
    }
    const waiting = await asOwner(
      ownerUrl,
      'select count(*)::int as count from outbox.messages where relayed_at is null'
    )

    await runCron(environment, RELAY)

    expect(status).toBe(202)
    expect(waiting).toEqual([{ count: 1 }])
    await waitForRows(
      ownerUrl,
      'select message_id from outbox.handled_messages',
      (rows) => rows.length === 2
    )
  })
})
