import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { ErasedAccount } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

// Three pages of 500, so the erasure lands while the second is being fetched.
const HISTORY = 1037

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: HISTORY })
})

describe('erasing an account during a History Import', () => {
  it('waits for the page being fetched, and leaves none of its Activities behind', async () => {
    await athletes.fake('/_fake/activities/hold', { after: 1 })
    const connection = await athletes.connectAs('user_erased_importing')
    await athletes.pageHeld()
    // A refused revocation leaves the token working, so the held page still stores what it fetched.
    await athletes.fake('/_fake/revocations/fail', { status: 400, times: 1 })

    const erasing = athletes.as('user_erased_importing', '/v1/me', {
      method: 'DELETE',
    })
    // Lets the page go once the erasure has either finished or is waiting for it.
    await Promise.race([
      erasing,
      waitForRows(
        ownerUrl,
        `select pid from pg_stat_activity where wait_event_type = 'Lock'`,
        (rows) => rows.length > 0
      ).catch(() => undefined),
    ])
    await athletes.fake('/_fake/activities/release', {})
    const erased = await erasing

    const left = await asOwner(
      ownerUrl,
      `select (select count(*)::int from training.activities where athlete_id = $1) as activities,
              (select count(*)::int from athletes.athletes where id = $1) as athletes`,
      [connection.athleteId]
    )
    expect(erased.status).toBe(200)
    expect(ErasedAccount.parse(await erased.json())).toEqual({
      status: 'erased',
    })
    expect(left).toEqual([{ activities: 0, athletes: 0 }])
  })
})
