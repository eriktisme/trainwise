import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { waitForRows } from '@/tests/jobs'

// Apart from webhooks.integration.spec.ts, whose own tests fill its time budget, since this one goes through the queue three times.
const USER = 'user_webhook_changes'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string

/** Sends a webhook from the fake Intervals.icu to the API, as Intervals.icu would. */
const sendWebhook = async (
  events: { type: string; activityId: string }[]
): Promise<void> => {
  await athletes.fake('/_fake/webhooks/send', {
    to: `${environment.services.api?.url}/providers/intervals/webhook`,
    secret: LOCAL_WEBHOOK_SECRET,
    events,
  })
}

const storedAs = (activityId: string) =>
  `select name from training.activities where provider_activity_id = '${activityId}'`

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
})

describe("Intervals.icu's webhooks", () => {
  it("bring a change and a deletion at Intervals.icu to the phone's next Update", async () => {
    await athletes.fake('/_fake/activities/upload', {
      id: 'i504',
      name: 'Tempo run',
    })
    await sendWebhook([{ type: 'ACTIVITY_UPLOADED', activityId: 'i504' }])
    await waitForRows(ownerUrl, storedAs('i504'), (rows) => rows.length === 1)
    const held = await athletes.updateOf(USER)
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
      `select 1 from training.activities where athlete_id = '${athleteId}' and measured_at is null`,
      (rows) => rows.length === 0
    )
    const changed = await athletes.updateAfter(USER, held.cursor)
    await athletes.fake('/_fake/activities/i504/delete', {})
    await sendWebhook([{ type: 'ACTIVITY_DELETED', activityId: 'i504' }])
    await waitForRows(ownerUrl, storedAs('i504'), (rows) => rows.length === 0)
    const removed = await athletes.updateAfter(USER, changed.cursor)

    // Only this Activity: measuring changed the others on the same page.
    expect(
      changed.activities.changed.filter((activity) => activity.id === id)
    ).toMatchObject([{ id, name: 'Renamed run' }])
    expect(removed.activities).toEqual({ changed: [], removed: [id] })
  })
})
