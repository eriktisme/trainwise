import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'

const NIGHTLY = '30 3 * * *'
const USER = 'user_wellness'
// Each made-up day holds sleep, a sleep score and a resting heart rate, and four days in five an HRV; today's night has not synced yet.
const DAYS = 10
const MEASURES = DAYS * 3 + 8 - 1

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string

const today = () => new Date().toISOString().slice(0, 10)
// The hour a morning read is named after.
const hourNow = () => Math.floor(Date.now() / (60 * 60 * 1000))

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
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  await athletes.fake('/_fake/wellness', { days: DAYS })
  await athletes.fake(`/_fake/wellness/${today()}`, { sleepSecs: null })
})

describe("an Athlete's wellness from Intervals.icu", () => {
  it('arrives with the Import', async () => {
    const first = await athletes.connectAs(USER)
    athleteId = first.athleteId
    await athletes.importEnded(first)

    await waitForRows(
      ownerUrl,
      `select 1 from wellness.measures where athlete_id = '${athleteId}'`,
      (rows) => rows.length === MEASURES
    )
  })

  it('asks nothing of an Update for an Athlete whose wellness lately holds no sleep', async () => {
    // As a device that sends HRV and resting heart rate but never sleep would leave it; put back after.
    const slept = await asOwner(
      ownerUrl,
      `delete from wellness.measures where athlete_id = $1 and measure = 'sleep duration'
       returning provider, account, day::text as day, value`,
      [athleteId]
    )

    await athletes.updateOf(USER)
    const asked = await waitedOnAsked()
    await asOwner(
      ownerUrl,
      `insert into wellness.measures (athlete_id, provider, account, day, measure, value, unit, plausible)
       select $1, provider, account, day, 'sleep duration', value, 'seconds', true
       from jsonb_to_recordset($2::jsonb) as t(provider text, account text, day date, value double precision)`,
      [athleteId, JSON.stringify(slept)]
    )

    expect(asked).toBe(0)
  })

  it("looks for this morning's sleep when the phone asks for an Update, at most once an hour, and the nightly pass catches it", async () => {
    // The day and the hour as the test began, so crossing midnight or the hour mid-test asks once more rather than fails.
    const day = today()
    const firstHour = hourNow()
    await athletes.updateOf(USER)
    await waitedOnHandled(1)
    await athletes.fake(`/_fake/wellness/${day}`, { sleepSecs: 27_000 })

    await athletes.updateOf(USER)
    expect(await waitedOnAsked()).toBe(hourNow() - firstHour + 1)
    await runCron(environment, NIGHTLY)

    await waitForRows(
      ownerUrl,
      `select value from wellness.measures
       where athlete_id = '${athleteId}' and day = '${day}' and measure = 'sleep duration'`,
      (rows) => rows[0]?.value === 27_000
    )
  })
})
