import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { IntervalsConnection } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'

const USER = 'user_losing_intervals'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string

const sendWebhook = (events: { type: string; activityId?: string }[]) =>
  athletes.fake('/_fake/webhooks/send', {
    to: `${environment.services.api?.url}/providers/intervals/webhook`,
    secret: LOCAL_WEBHOOK_SECRET,
    events,
  })

const connectionNow = async () =>
  IntervalsConnection.parse(
    await (await athletes.as(USER, '/v1/providers/intervals')).json()
  )

const fetchedAtIntervals = async () =>
  ((await athletes.fake('/_fake/activities/requests')).fetched ??
    []) as string[]

const checksHandled = `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
   where m.type = 'check intervals access'`

const handled = (activityId: string) =>
  `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
   where m.type = 'sync activity' and m.payload->>'activityId' = '${activityId}'`

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
  // Connecting also asked for the Thresholds; once handled, only what a test sends can use the token.
  await waitForRows(
    ownerUrl,
    `select 1 from outbox.messages m
     where not exists (select 1 from outbox.handled_messages h where h.message_id = m.id)`,
    (rows) => rows.length === 0
  )
})

describe('a Connection Intervals.icu no longer accepts', () => {
  it('is marked lost once Intervals.icu refuses the token, shown as lost, and never called again until the Athlete reconnects', async () => {
    const { issued } = (await athletes.fake('/_fake/tokens')) as {
      issued: string[]
    }
    // As the Athlete removing TrainWise at Intervals.icu does.
    await fetch(
      `${environment.services.intervals?.url}/api/v1/disconnect-app`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${issued[0]}` },
      }
    )
    await athletes.fake('/_fake/activities/upload', { id: 'i601' })

    await sendWebhook([{ type: 'ACTIVITY_UPLOADED', activityId: 'i601' }])
    await waitForRows(
      ownerUrl,
      `select lost_at from providers.connections where athlete_id = '${athleteId}' and lost_at is not null`,
      (rows) => rows.length === 1
    )
    const lost = await connectionNow()
    const fetchedWhenLost = await fetchedAtIntervals()
    await sendWebhook([{ type: 'ACTIVITY_UPLOADED', activityId: 'i602' }])
    await waitForRows(ownerUrl, handled('i602'), (rows) => rows.length === 1)
    const fetchedAfter = await fetchedAtIntervals()
    await athletes.connectAs(USER)
    const reconnected = await connectionNow()

    expect(lost.status).toBe('lost')
    expect(fetchedWhenLost).toEqual(['i601'])
    expect(fetchedAfter).toEqual(fetchedWhenLost)
    expect(reconnected.status).toBe('connected')
  })

  it('stays working when Intervals.icu says access changed late, after the Athlete reconnected', async () => {
    await sendWebhook([{ type: 'APP_SCOPE_CHANGED' }])
    await waitForRows(ownerUrl, checksHandled, (rows) => rows.length === 1)

    expect((await connectionNow()).status).toBe('connected')
  })

  it('is marked lost when Intervals.icu says access changed and refuses the token', async () => {
    const { issued } = (await athletes.fake('/_fake/tokens')) as {
      issued: string[]
    }
    await fetch(
      `${environment.services.intervals?.url}/api/v1/disconnect-app`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${issued.at(-1)}` },
      }
    )

    await sendWebhook([{ type: 'APP_SCOPE_CHANGED' }])
    await waitForRows(
      ownerUrl,
      `select 1 from providers.connections where athlete_id = '${athleteId}' and lost_at is not null`,
      (rows) => rows.length === 1
    )

    expect((await connectionNow()).status).toBe('lost')
  })

  it("leaves each time it was made, lost and removed in the account's history", async () => {
    await athletes.as(USER, '/v1/providers/intervals', { method: 'DELETE' })

    const history = await asOwner(
      ownerUrl,
      `select kind, provider from athletes.account_history
       where athlete_id = $1 and kind like 'connection %' order by recorded_at`,
      [athleteId]
    )
    expect(new Set(history.map(({ provider }) => provider))).toEqual(
      new Set(['intervals.icu'])
    )
    expect(history.map(({ kind }) => kind)).toEqual([
      'connection made',
      'connection lost',
      'connection made',
      'connection lost',
      'connection removed',
    ])
  })
})
