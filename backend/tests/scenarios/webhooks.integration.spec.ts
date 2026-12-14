import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let first: string
let second: string
let synthetic: string

/** Sends a webhook from the fake Intervals.icu to the API, as Intervals.icu would, and answers the API's status. */
const sendWebhook = async (
  events: { type: string; activityId?: string; timestamp?: string }[],
  // Null sends none at all.
  secret: string | null = LOCAL_WEBHOOK_SECRET
): Promise<number> => {
  const sent = await athletes.fake('/_fake/webhooks/send', {
    to: `${environment.services.api?.url}/providers/intervals/webhook`,
    secret: secret ?? undefined,
    events,
  })
  return Number(sent.status)
}

const storedAs = (activityId: string) =>
  `select athlete_id, name, average_power from training.activities where provider_activity_id = '${activityId}' order by athlete_id`

const messagesAbout = (activityId: string) =>
  asOwner(
    ownerUrl,
    `select athlete_id from outbox.messages where type = 'sync activity' and payload->>'activityId' = $1`,
    [activityId]
  )

// Two Athletes connected to the one fake Intervals.icu account, and a Synthetic Athlete connected to it too.
beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  const api = await connect(database.workerUrl)
  await api
    .asUser('user_synthetic_webhooks', (user) => addSyntheticAthlete(user))
    .finally(() => api.close())
  const connections = await Promise.all([
    athletes.connectAs('user_first_webhooks'),
    athletes.connectAs('user_second_webhooks'),
    athletes.connectAs('user_synthetic_webhooks'),
  ])
  first = connections[0].athleteId
  second = connections[1].athleteId
  synthetic = connections[2].athleteId
  await Promise.all(
    connections
      .slice(0, 2)
      .map((connection) => athletes.importEnded(connection))
  )
})

describe("Intervals.icu's webhooks", () => {
  it('are refused without the shared secret, or with a wrong one', async () => {
    await athletes.fake('/_fake/activities/upload', { id: 'i501' })

    const missing = await sendWebhook(
      [{ type: 'ACTIVITY_UPLOADED', activityId: 'i501' }],
      null
    )
    const wrong = await sendWebhook(
      [{ type: 'ACTIVITY_UPLOADED', activityId: 'i501' }],
      `${LOCAL_WEBHOOK_SECRET}x`
    )

    expect([missing, wrong]).toEqual([401, 401])
    expect(await messagesAbout('i501')).toEqual([])
  })

  it('add a new Activity once for every real Athlete holding the account, and never again when sent twice', async () => {
    await athletes.fake('/_fake/activities/upload', {
      id: 'i502',
      name: 'Watch run',
    })
    const event = {
      type: 'ACTIVITY_UPLOADED',
      activityId: 'i502',
      timestamp: '2027-01-12T18:00:00.000+00:00',
    }

    const answered = await sendWebhook([event])
    const stored = await waitForRows(
      ownerUrl,
      storedAs('i502'),
      (rows) => rows.length === 2
    )
    const again = await sendWebhook([event])

    expect([answered, again]).toEqual([200, 200])
    const bothAthletes = [first, second].toSorted((a, b) => a.localeCompare(b))
    const athletesOf = (rows: { athlete_id?: unknown }[]) =>
      rows
        .map((row) => String(row.athlete_id))
        .toSorted((a, b) => a.localeCompare(b))
    expect(athletesOf(stored)).toEqual(bothAthletes)
    expect(athletesOf(await messagesAbout('i502'))).toEqual(bothAthletes)
    expect(
      await asOwner(ownerUrl, storedAs('i502')).then((rows) => rows.length)
    ).toBe(2)
  })

  it('never record anything for a Synthetic Athlete holding the account', async () => {
    await athletes.fake('/_fake/activities/upload', { id: 'i503' })

    await sendWebhook([{ type: 'ACTIVITY_UPLOADED', activityId: 'i503' }])
    await waitForRows(ownerUrl, storedAs('i503'), (rows) => rows.length === 2)

    expect(
      (await messagesAbout('i503')).map((row) => row.athlete_id)
    ).not.toContain(synthetic)
    expect(
      await asOwner(
        ownerUrl,
        'select count(*)::int as count from training.activities where athlete_id = $1',
        [synthetic]
      )
    ).toEqual([{ count: 0 }])
  })

  it("bring a change and a deletion at Intervals.icu to the phone's next Update", async () => {
    await athletes.fake('/_fake/activities/upload', {
      id: 'i504',
      name: 'Tempo run',
    })
    await sendWebhook([{ type: 'ACTIVITY_UPLOADED', activityId: 'i504' }])
    await waitForRows(ownerUrl, storedAs('i504'), (rows) => rows.length === 2)
    const held = await athletes.updateOf('user_first_webhooks')
    const id = held.activities.changed.find(
      (activity) => activity.name === 'Tempo run'
    )?.id

    await athletes.fake('/_fake/activities/i504/change', {
      name: 'Renamed run',
    })
    await sendWebhook([{ type: 'ACTIVITY_UPDATED', activityId: 'i504' }])
    await waitForRows(ownerUrl, storedAs('i504'), (rows) =>
      rows.every((row) => row.name === 'Renamed run')
    )
    // Measuring changes an Activity too, so the Updates wait until it has measured every one of them.
    await waitForRows(
      ownerUrl,
      `select 1 from training.activities where athlete_id = '${first}' and measured_at is null`,
      (rows) => rows.length === 0
    )
    const changed = await athletes.updateAfter(
      'user_first_webhooks',
      held.cursor
    )
    await athletes.fake('/_fake/activities/i504/delete', {})
    await sendWebhook([{ type: 'ACTIVITY_DELETED', activityId: 'i504' }])
    await waitForRows(ownerUrl, storedAs('i504'), (rows) => rows.length === 0)
    const removed = await athletes.updateAfter(
      'user_first_webhooks',
      changed.cursor
    )

    // Only this Activity: measuring changed the others on the same page.
    expect(
      changed.activities.changed.filter((activity) => activity.id === id)
    ).toMatchObject([{ id, name: 'Renamed run' }])
    expect(removed.activities).toEqual({ changed: [], removed: [id] })
  })

  it('fetch an Activity once for a burst of webhooks about it', async () => {
    await athletes.fake('/_fake/activities/upload', { id: 'i505' })

    await sendWebhook(
      ['ACTIVITY_UPLOADED', 'ACTIVITY_ANALYZED', 'ACTIVITY_UPDATED'].map(
        (type, at) => ({
          type,
          activityId: 'i505',
          timestamp: `2027-01-12T18:0${at}:00.000+00:00`,
        })
      )
    )
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.payload->>'activityId' = 'i505'`,
      (rows) => rows.length === 6
    )
    const { fetched } = (await athletes.fake('/_fake/activities/requests')) as {
      fetched: string[]
    }

    // Once for each of the two real Athletes holding the account.
    expect(fetched.filter((id) => id === 'i505')).toHaveLength(2)
    expect(await asOwner(ownerUrl, storedAs('i505'))).toHaveLength(2)
  })

  // Intervals.icu answers null for a value it has none of, such as power on a run without a power meter.
  it('add an Activity Intervals.icu sends with nulls for what it could not measure', async () => {
    await athletes.fake('/_fake/activities/upload', {
      id: 'i506',
      name: 'Run without power',
      intervals: [{ type: 'WORK', moving_time: 600, average_watts: null }],
    })
    await athletes.fake('/_fake/activities/i506/change', {
      icu_average_watts: null,
      icu_training_load: null,
      _note: null,
    })

    await sendWebhook([{ type: 'ACTIVITY_UPLOADED', activityId: 'i506' }])
    const stored = await waitForRows(
      ownerUrl,
      storedAs('i506'),
      (rows) => rows.length === 2
    )

    expect(
      stored.map(({ name, average_power }) => ({ name, average_power }))
    ).toEqual([
      { name: 'Run without power', average_power: null },
      { name: 'Run without power', average_power: null },
    ])
  })
})
