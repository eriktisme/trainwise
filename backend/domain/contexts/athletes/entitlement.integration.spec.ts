import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  entitlementOf,
  signIn,
  storeEntitlement,
} from '@/domain/contexts/athletes'
import {
  actForUser,
  connect,
  type JobsConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

import type { EntitlementRead } from './domain/entitlement'

let jobs: JobsConnection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', { with: [] })
  const { jobsUrl } = await migratedDatabase(environment)
  jobs = await connect(jobsUrl, { login: 'jobs' })
})

afterAll(() => jobs.close())

const january = (day: number) => new Date(Date.UTC(2027, 0, day))

const reading = (active: boolean, endsAt: Date | null): EntitlementRead => ({
  active,
  endsAt,
  kind: active ? 'paid' : null,
  productId: 'prodmonthly',
  store: 'app store',
  renews: active,
  onTrial: false,
})

/** What is stored after RevenueCat answered each of these, asked on that day of January. */
const after = async (
  user: string,
  ...reads: readonly (readonly [day: number, read: EntitlementRead])[]
) => {
  await jobs[actForUser](user, async (signedIn) => {
    const athlete = await signIn(signedIn)
    for (const [day, read] of reads)
      await storeEntitlement(athlete, read, january(day))
  })
  // Read on its own, as a request would, since storing one goes on as the role that may write it.
  return jobs[actForUser](user, async (signedIn) =>
    entitlementOf(await signIn(signedIn), january(1))
  )
}

const endedOn = (day: number) => ({
  active: false,
  endsAt: january(day).toISOString(),
})

describe('storing an Entitlement', () => {
  it('dates its end by when access ended, and later reads leave that', async () => {
    const over = reading(false, january(5))

    // The period ended on the 5th, and its grace period on the 21st.
    expect(
      await after(
        'user_grace',
        [6, reading(true, january(21))],
        [22, over],
        [23, over]
      )
    ).toMatchObject(endedOn(21))
    // Refunded on the 8th, well before the period's end.
    expect(
      await after(
        'user_refund',
        [6, reading(true, january(30))],
        [8, reading(false, january(8))],
        [9, reading(false, january(9))]
      )
    ).toMatchObject(endedOn(8))
    expect(
      await after('user_no_end', [2, reading(true, null)], [9, over])
    ).toMatchObject(endedOn(5))
  })

  it('never replaces an answer with an older one that arrives late', async () => {
    expect(
      await after(
        'user_late',
        [6, reading(true, january(30))],
        [5, reading(false, january(5))]
      )
    ).toMatchObject({ active: true, endsAt: january(30).toISOString() })
  })
})
