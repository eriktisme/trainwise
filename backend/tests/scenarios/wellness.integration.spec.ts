import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'

const NIGHTLY = '30 3 * * *'
const USER = 'user_wellness'
// Each made-up day holds sleep, a sleep score and a resting heart rate, and four days in five an HRV.
const DAYS = 10
const MEASURES = DAYS * 3 + 8

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string

const dayAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

const stored = () =>
  asOwner(
    ownerUrl,
    `select count(*)::int as count, max(changed_at) as changed from wellness.measures where athlete_id = $1`,
    [athleteId]
  )

const valueOf = (day: string, measure: string, value: number) =>
  waitForRows(
    ownerUrl,
    `select value from wellness.measures
     where athlete_id = '${athleteId}' and day = '${day}' and measure = '${measure}'`,
    (rows) => rows[0]?.value === value
  )

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  await athletes.fake('/_fake/wellness', { days: DAYS })
})

describe("an Athlete's wellness from Intervals.icu", () => {
  it('arrives with the Import, after the Activities, and importing again adds nothing', async () => {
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
      (rows) => rows.length === 2
    )

    expect(await stored()).toEqual([before])
    expect(before).toMatchObject({ count: MEASURES })
  })

  it('brings in a new morning by webhook, and one whose webhook was missed by the nightly catch-up', async () => {
    await athletes.fake(`/_fake/wellness/${dayAgo(0)}`, { restingHR: 58 })
    await athletes.fake('/_fake/webhooks/send', {
      to: `${environment.services.api?.url}/providers/intervals/webhook`,
      authorization: LOCAL_WEBHOOK_SECRET,
      events: [{ type: 'WELLNESS_UPDATED' }],
    })
    await valueOf(dayAgo(0), 'resting heart rate', 58)

    await athletes.fake(`/_fake/wellness/${dayAgo(1)}`, { sleepSecs: 30_000 })
    await runCron(environment, NIGHTLY)

    await valueOf(dayAgo(1), 'sleep duration', 30_000)
  })
})
