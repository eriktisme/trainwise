import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, PATIENCE_MS, runCron, waitForRows } from '@/tests/jobs'

const NIGHTLY = '30 3 * * *'
const USER = 'user_wellness'
// Each made-up day holds sleep, a sleep score and a resting heart rate, and four days in five an HRV; today's night has not synced yet.
const DAYS = 10
const MEASURES = DAYS * 3 + 8 - 1
// The fake's days all fall in the last weeks, so each Import reads only the last year.
const HISTORY_REQUESTS = 1

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string

const today = () => new Date().toISOString().slice(0, 10)

const stored = () =>
  asOwner(
    ownerUrl,
    `select count(*)::int as count, max(changed_at) as changed from wellness.measures where athlete_id = $1`,
    [athleteId]
  )

// Every wellness message handled for the Athlete on the lane an Athlete waits on: the morning read, the nightly pass and a webhook.
const waitedOnHandled = (count: number) =>
  waitForRows(
    ownerUrl,
    `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
     where m.athlete_id = '${athleteId}' and m.type = 'sync wellness' and m.payload->>'background' = 'false'`,
    (rows) => rows.length === count
  )

const waitedOnAsked = async () =>
  (
    await asOwner(
      ownerUrl,
      `select 1 from outbox.messages where athlete_id = $1 and type = 'sync wellness' and payload->>'background' = 'false'`,
      [athleteId]
    )
  ).length

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  await athletes.fake('/_fake/wellness', { days: DAYS })
  await athletes.fake(`/_fake/wellness/${today()}`, { sleepSecs: null })
})

describe("an Athlete's wellness from Intervals.icu", () => {
  it('arrives with the Import, a year a request while the wellness reaches further back, and importing again adds nothing', async () => {
    const first = await athletes.connectAs(USER)
    athleteId = first.athleteId
    await athletes.importEnded(first)
    await waitForRows(
      ownerUrl,
      `select 1 from wellness.measures where athlete_id = '${athleteId}'`,
      (rows) => rows.length === MEASURES
    )
    const [before] = await stored()

    await athletes.importEnded(await athletes.connectAs(USER))
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.athlete_id = '${athleteId}' and m.type = 'sync wellness'`,
      (rows) => rows.length === 2 * HISTORY_REQUESTS
    )

    expect(await stored()).toEqual([before])
    expect(before).toMatchObject({ count: MEASURES })
  })

  it("looks for this morning's sleep when the phone asks for an Update, at most once an hour, and the nightly pass catches it", async () => {
    await athletes.updateOf(USER)
    await waitedOnHandled(1)
    await athletes.fake(`/_fake/wellness/${today()}`, { sleepSecs: 27_000 })

    await athletes.updateOf(USER)
    expect(await waitedOnAsked()).toBe(1)
    await runCron(environment, NIGHTLY)

    await waitForRows(
      ownerUrl,
      `select value from wellness.measures
       where athlete_id = '${athleteId}' and day = '${today()}' and measure = 'sleep duration'`,
      (rows) => rows[0]?.value === 27_000
    )
  })

  it('stores nothing a request sent for a Connection since replaced brought back', async () => {
    const asked = await waitedOnAsked()
    await athletes.fake('/_fake/wellness/hold', {})
    await athletes.fake('/_fake/webhooks/send', {
      to: `${environment.services.api?.url}/providers/intervals/webhook`,
      secret: LOCAL_WEBHOOK_SECRET,
      events: [{ type: 'WELLNESS_UPDATED' }],
    })
    const deadline = Date.now() + PATIENCE_MS
    while ((await athletes.fake('/_fake/wellness/requests')).held !== 1) {
      if (Date.now() > deadline) throw new Error('No list was held.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }

    // What the held request brings back is the old account's, marked so it shows if stored.
    await athletes.fake('/_fake/wellness/mark', {
      account: 'i100001',
      restingHR: 99,
    })
    await athletes.fake('/_fake/athlete', { id: 'i100002' })
    const replaced = await athletes.connectAs(USER)
    await athletes.fake('/_fake/wellness/release', {})
    await waitedOnHandled(asked + 1)
    const marked = await asOwner(
      ownerUrl,
      `select day from wellness.measures where athlete_id = $1 and value = 99`,
      [athleteId]
    )
    await athletes.importEnded(replaced)

    expect(marked).toEqual([])
  })
})
