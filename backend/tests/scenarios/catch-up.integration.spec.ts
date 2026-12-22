import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { objectiveLine } from '@/tests/logs'
import { countedBy } from '@/tests/objectives'
import { localSentry } from '@/tests/sentry'

const NIGHTLY = '30 3 * * *'
const USER = 'user_catching_up'
const NOT_AGREED = 'user_catching_up_not_agreed'

const clerk = await localClerk()
const sentry = await localSentry()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string
let notAgreed: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      sentryDsn: sentry.dsn,
    },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
  // Connected hours ago too, so the nightly run would bring in the missed run if it read anything of theirs.
  notAgreed = (await athletes.connectAs(NOT_AGREED, { agreed: false }))
    .athleteId
  await asOwner(
    ownerUrl,
    `update providers.connections set connected_at = connected_at - interval '5 hours' where athlete_id = $1`,
    [notAgreed]
  )
})

afterAll(async () => {
  await sentry.close()
})

describe('the nightly catch-up', () => {
  it('adds an Activity no webhook told TrainWise about, the phone gets it, and Sentry hears webhooks went silent', async () => {
    // As if connected hours ago, so the missed run came after the Connection and long enough ago for its webhook.
    for (const table of ['connections', 'imports'])
      await asOwner(
        ownerUrl,
        `update providers.${table} set connected_at = connected_at - interval '5 hours' where athlete_id = $1`,
        [athleteId]
      )
    await athletes.fake('/_fake/activities/upload', {
      id: 'i701',
      name: 'Missed run',
      createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
    })
    const held = await athletes.updateOf(USER)

    await runCron(environment, NIGHTLY)
    // It then measures what it stored, and the history, which the phone is sent again with what was found.
    await waitForRows(
      ownerUrl,
      `select 1 from training.activities where athlete_id = '${athleteId}' and measured_at is not null`,
      (rows) => rows.length === 4
    )
    const next = await athletes.updateAfter(USER, held.cursor)

    expect(next.activities.changed.map((activity) => activity.name)).toContain(
      'Missed run'
    )
    const reported = await sentry.nextEvent()
    expect(reported.event.transaction).toBe('nightly catch-up')
    expect(reported.event.exception?.values?.at(-1)?.type).toBe(
      'IntervalsWebhooksSilent'
    )
    // Each counts as an Activity that arrived late.
    const missed = await objectiveLine(
      'jobs',
      'activities missed by webhooks',
      (line) => line.athleteId === athleteId
    )
    expect(missed).toMatchObject({ count: 1 })
    expect(await countedBy(environment, 'activities_arrive', [missed])).toEqual(
      { good: 0, bad: 1 }
    )
  })

  it('gives a place to an Activity a Worker on older code left without one, even when nothing else changed', async () => {
    const held = await athletes.updateOf(USER)
    await asOwner(
      ownerUrl,
      `insert into training.activities (id, athlete_id, sport, name, started_at, duration_seconds, training_load)
       values (gen_random_uuid(), $1, 'running', 'Written by an older Worker', now(), 600, 10)`,
      [athleteId]
    )

    // i701 is unchanged at Intervals.icu, so syncing it again writes nothing of its own.
    await athletes.fake('/_fake/webhooks/send', {
      to: `${environment.services.api?.url}/providers/intervals/webhook`,
      secret: LOCAL_WEBHOOK_SECRET,
      events: [{ type: 'ACTIVITY_UPDATED', activityId: 'i701' }],
    })
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.athlete_id = '${athleteId}' and m.type = 'sync activity'`,
      (rows) => rows.length === 1
    )
    const next = await athletes.updateAfter(USER, held.cursor)

    expect(next.activities.changed.map((activity) => activity.name)).toEqual([
      'Written by an older Worker',
    ])
  })

  it('brings in nothing, nightly or from a webhook, for an Athlete who has not agreed to the use of their health data', async () => {
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.athlete_id = '${notAgreed}' and m.type in ('catch up activities', 'sync activity')`,
      (rows) => rows.length === 2
    )

    expect(
      await asOwner(
        ownerUrl,
        `select name from training.activities where athlete_id = $1`,
        [notAgreed]
      )
    ).toEqual([])
  })
})
