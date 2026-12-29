import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  entitlementOf,
  hasAccess,
  signIn,
  storeEntitlement,
} from '@/domain/contexts/athletes'
import {
  actForUser,
  connect,
  type JobsConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { NO_LAUNCH } from '@/tests/launch'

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
  periodStartsAt: null,
  storePeriodEndsAt: null,
  kind: active ? 'paid' : null,
  productId: 'prodmonthly',
  billing: 'monthly',
  store: 'app store',
  renews: active,
  onTrial: false,
  sandbox: false,
})

const launchOn = (day: number) => ({
  launchAt: january(day),
  betaTesters: 'everyone before launch',
})

const store = (
  user: string,
  reads: readonly (readonly [day: number, read: EntitlementRead])[]
) =>
  jobs[actForUser](user, async (signedIn) => {
    const athlete = await signIn(signedIn)
    for (const [day, read] of reads)
      await storeEntitlement(athlete, read, january(day))
  })

/** What is stored after RevenueCat answered each of these, asked on that day of January. */
const after = async (
  user: string,
  ...reads: readonly (readonly [day: number, read: EntitlementRead])[]
) => {
  await store(user, reads)
  // Read on its own, as a request would, since storing one goes on as the role that may write it.
  return jobs[actForUser](user, async (signedIn) =>
    entitlementOf(await signIn(signedIn), NO_LAUNCH, january(1))
  )
}

/** The Entitlement on that day of January, after RevenueCat gave the answer on the 2nd, with launch on another. */
const onDay = async (
  user: string,
  { day, launch, read }: { day: number; launch: number; read?: EntitlementRead }
) => {
  if (read !== undefined) await store(user, [[2, read]])
  return jobs[actForUser](user, async (signedIn) => {
    const athlete = await signIn(signedIn)
    const entitlement = await entitlementOf(
      athlete,
      launchOn(launch),
      january(day)
    )
    expect(await hasAccess(athlete, launchOn(launch), january(day))).toBe(
      entitlement.active
    )
    return entitlement
  })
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

describe('access before launch', () => {
  it('is free until launch day, wherever that has moved to', async () => {
    const free = (day: number) => ({
      active: true,
      kind: 'granted',
      endsAt: january(day).toISOString(),
    })

    expect(await onDay('user_beta', { day: 10, launch: 20 })).toMatchObject(
      free(20)
    )
    expect(await onDay('user_beta', { day: 10, launch: 25 })).toMatchObject(
      free(25)
    )
    expect(await onDay('user_beta', { day: 10, launch: 9 })).toMatchObject(
      endedOn(9)
    )
  })

  it('leaves an Athlete who pays or is in a trial their own Entitlement', async () => {
    const trial = { ...reading(true, january(15)), onTrial: true }
    const paid = reading(true, january(15))

    expect(
      await onDay('user_pays', { day: 10, launch: 20, read: paid })
    ).toMatchObject({
      kind: 'paid',
      store: 'app store',
      renews: true,
      endsAt: january(15).toISOString(),
    })
    // Their own ended on the 15th, and launch is still to come.
    expect(
      await onDay('user_tried', { day: 16, launch: 20, read: trial })
    ).toEqual({
      active: true,
      kind: 'granted',
      endsAt: january(20).toISOString(),
      store: null,
      billing: null,
      renews: false,
      hadTrial: true,
    })
  })
})
