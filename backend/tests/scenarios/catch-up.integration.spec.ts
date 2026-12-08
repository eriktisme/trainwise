import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { runCron, waitForRows } from '@/tests/jobs'

const NIGHTLY = '30 3 * * *'
const USER = 'user_catching_up'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  await athletes.importEnded(await athletes.connectAs(USER))
})

describe('the nightly catch-up', () => {
  it('adds an Activity no webhook told TrainWise about, and the phone gets it', async () => {
    // Uploaded after the Import, with no webhook, as a Strava-synced or missed one would be.
    await athletes.fake('/_fake/activities/upload', {
      id: 'i701',
      name: 'Missed run',
    })
    const held = await athletes.updateOf(USER)

    await runCron(environment, NIGHTLY)
    await waitForRows(
      ownerUrl,
      "select 1 from training.activities where provider_activity_id = 'i701'",
      (rows) => rows.length === 1
    )
    const next = await athletes.updateAfter(USER, held.cursor)

    expect(next.activities.changed.map((activity) => activity.name)).toEqual([
      'Missed run',
    ])
  })
})
