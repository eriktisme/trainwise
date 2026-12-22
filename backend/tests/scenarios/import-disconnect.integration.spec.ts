import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { IntervalsConnection } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

// Three pages of 500, so a disconnect lands part-way.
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

describe('disconnecting during an Import', () => {
  it('stops it after the page it was fetching, and the token is never used once disconnected', async () => {
    await athletes.fake('/_fake/activities/hold', { after: 1 })
    const connection = await athletes.connectAs('user_leaving')
    await athletes.pageHeld()

    const disconnecting = athletes.as(
      'user_leaving',
      '/v1/providers/intervals',
      {
        method: 'DELETE',
      }
    )
    // Lets the page go once the disconnect has either finished or is waiting for it.
    await Promise.race([
      disconnecting,
      waitForRows(
        ownerUrl,
        `select pid from pg_stat_activity
         where wait_event_type = 'Lock' and query ilike 'delete from "providers"."connections"%'`,
        (rows) => rows.length > 0
      ).catch(() => undefined),
    ])
    await athletes.fake('/_fake/activities/release', {})
    const disconnected = IntervalsConnection.parse(
      await (await disconnecting).json()
    )
    const ended = await athletes.importEnded(connection)

    const { listed } = (await athletes.fake('/_fake/activities/requests')) as {
      listed: { status: number }[]
    }
    const tokens = (await (
      await fetch(`${environment.services.intervals?.url}/_fake/tokens`)
    ).json()) as { issued: string[]; revoked: string[] }
    const [stored] = await asOwner(
      ownerUrl,
      'select count(*)::int as count from training.activities where athlete_id = $1',
      [connection.athleteId]
    )
    const { import: progress } = await athletes.updateOf('user_leaving')
    expect(disconnected).toEqual({ status: 'not connected' })
    expect(ended).toBe('complete')
    expect(tokens.revoked).toEqual(tokens.issued)
    expect(listed.map((page) => page.status)).toEqual([200, 200])
    // Two pages of 500, the second starting with the last of the first.
    expect(stored).toEqual({ count: 999 })
    expect(progress).toBeNull()
  })
})
