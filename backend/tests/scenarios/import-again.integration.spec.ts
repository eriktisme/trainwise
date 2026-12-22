import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner } from '@/tests/jobs'

const clerk = await localClerk()
let ownerUrl: string
let athletes: ReturnType<typeof importing>

// Three pages of 500, as in import.integration.spec.ts; on its own, so measuring another Athlete's history never shares its budget.
const HISTORY = 1037

beforeAll(async () => {
  const environment: TestEnvironment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: HISTORY })
})

const storedFor = (athleteId: string) =>
  asOwner(
    ownerUrl,
    `select count(*)::int as count, count(distinct provider_activity_id)::int as distinct
     from training.activities where athlete_id = $1 and provider = 'intervals.icu'`,
    [athleteId]
  )

describe('importing the same history again', () => {
  it('ends with one copy of each Activity when connecting again imports the same history again', async () => {
    const first = await athletes.connectAs('user_twice')
    await athletes.importEnded(first)
    const again = await athletes.connectAs('user_twice')
    await athletes.importEnded(again)

    const [stored] = await storedFor(again.athleteId)
    const { import: progress } = await athletes.updateOf('user_twice')
    expect(again.connectedAt.getTime()).toBeGreaterThan(
      first.connectedAt.getTime()
    )
    expect(stored).toEqual({ count: HISTORY, distinct: HISTORY })
    expect(progress).toMatchObject({ status: 'done', activities: HISTORY })
  })
})
