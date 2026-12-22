import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { localSentry } from '@/tests/sentry'

const NIGHTLY = '30 3 * * *'

const sentry = await localSentry()
let environment: TestEnvironment
let ownerUrl: string
const lost = { id: uuidv7(), athleteId: uuidv7() }

const addMessage = async (
  type: string,
  {
    id = uuidv7(),
    athleteId = uuidv7(),
    relayedHoursAgo,
    handled = false,
    dead = false,
  }: {
    id?: string
    athleteId?: string
    relayedHoursAgo: number
    handled?: boolean
    dead?: boolean
  }
): Promise<void> => {
  await asOwner(
    ownerUrl,
    `insert into outbox.messages (id, athlete_id, type, payload, relayed_at, dead_at)
     values ($1, $2, $3, '{}', now() - make_interval(hours => $4), case when $5 then now() end)`,
    [id, athleteId, type, relayedHoursAgo, dead]
  )
  if (handled)
    await asOwner(
      ownerUrl,
      `insert into outbox.handled_messages (message_id, handled_at) values ($1, now() - make_interval(hours => $2))`,
      [id, relayedHoursAgo]
    )
}

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'intervals', 'console'],
    settings: { sentryDsn: sentry.dsn },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  await addMessage('handled.old', { relayedHoursAgo: 30 * 24, handled: true })
  await addMessage('handled.recent', { relayedHoursAgo: 24, handled: true })
  await addMessage('dead', { relayedHoursAgo: 30 * 24, dead: true })
  await addMessage('lost', { ...lost, relayedHoursAgo: 30 * 24 })
  // Still within its retries, so not lost yet.
  await addMessage('in.queue', { relayedHoursAgo: 1 })

  await runCron(environment, NIGHTLY)

  await waitForRows(
    ownerUrl,
    `select id from outbox.messages
     where type = 'handled.old' or (type = 'lost' and relayed_at is not null)`,
    (rows) => rows.length === 0
  )
})

afterAll(async () => {
  await sentry.close()
})

const messagesLeft = () =>
  asOwner(
    ownerUrl,
    'select type, relayed_at is null as waiting from outbox.messages order by type'
  )

describe('the nightly run', () => {
  it('forgets messages handled weeks ago, and keeps recent, dead and never handled ones', async () => {
    const left = await messagesLeft()
    const handled = await asOwner(
      ownerUrl,
      'select count(*)::int as count from outbox.handled_messages'
    )

    expect(left.map((row) => row.type)).toEqual([
      'dead',
      'handled.recent',
      'in.queue',
      'lost',
    ])
    expect(handled).toEqual([{ count: 1 }])
  })

  it('sends again a message relayed a day ago and never handled, and reports it to Sentry without its IDs', async () => {
    const left = await messagesLeft()
    const reported = await sentry.nextEvent()

    expect(left).toEqual([
      { type: 'dead', waiting: false },
      { type: 'handled.recent', waiting: false },
      { type: 'in.queue', waiting: false },
      { type: 'lost', waiting: true },
    ])
    expect(reported.event.exception?.values?.at(-1)?.value).toBe(
      'MessageLost lost'
    )
    expect(reported.raw).not.toContain(lost.id)
    expect(reported.raw).not.toContain(lost.athleteId)
  })

  it('starts once a night, even when its Cron Trigger fires again', async () => {
    await expect(runCron(environment, NIGHTLY)).resolves.toBeUndefined()
  })
})
