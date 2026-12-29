import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn, storeEntitlement } from '@/domain/contexts/athletes'
import {
  actForUser,
  connect,
  type JobsConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import type { EntitlementRead } from './domain/entitlement'

let ownerUrl: string
let jobs: JobsConnection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', { with: [] })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(() => jobs.close())

const january = (day: number) => new Date(Date.UTC(2027, 0, day))

const PAID: EntitlementRead = {
  active: true,
  endsAt: january(8),
  periodStartsAt: january(1),
  kind: 'paid',
  productId: 'prodmonthly',
  billing: 'monthly',
  store: 'app store',
  renews: true,
  onTrial: false,
  sandbox: false,
}

const GRANTED: EntitlementRead = {
  ...PAID,
  kind: 'granted',
  store: null,
  renews: false,
}

const OVER: EntitlementRead = {
  ...PAID,
  active: false,
  kind: null,
  periodStartsAt: null,
  renews: false,
}

/** What the history says after RevenueCat gave each answer twice, asked on that day of January. */
const historyAfter = async (
  user: string,
  ...reads: readonly (readonly [day: number, read: EntitlementRead])[]
) => {
  for (const [day, read] of reads.flatMap((each) => [each, each]))
    await jobs[actForUser](user, async (signedIn) =>
      storeEntitlement(await signIn(signedIn), read, january(day))
    )
  const rows = await asOwner(
    ownerUrl,
    `select h.kind, h.happened_at from athletes.account_history h
     join athletes.athletes a on a.id = h.athlete_id
     where a.user_id = $1 order by h.recorded_at, h.kind desc`,
    [user]
  )
  return rows.map(({ kind, happened_at: at }) => [kind, at])
}

describe('the history of a subscription', () => {
  it('has each change once, and a time only where RevenueCat gives it', async () => {
    const renewed = {
      ...PAID,
      endsAt: january(15),
      periodStartsAt: january(8),
    }

    expect(
      await historyAfter(
        'user_subscribes',
        [2, { ...PAID, kind: 'trial', onTrial: true }],
        [9, renewed],
        [10, { ...renewed, renews: false }],
        [16, { ...OVER, endsAt: january(15) }]
      )
    ).toEqual([
      ['subscription started', january(1)],
      ['subscription renewed', january(8)],
      ['subscription renewal off', null],
      ['subscription ended', january(15)],
    ])
  })

  it('has no renewal for a grace period, and nothing for days TrainWise granted', async () => {
    expect(
      await historyAfter(
        'user_cannot_pay',
        [2, PAID],
        [9, { ...PAID, kind: 'grace period', endsAt: january(24) }]
      )
    ).toEqual([['subscription started', january(1)]])
    expect(await historyAfter('user_granted', [2, GRANTED], [9, OVER])).toEqual(
      []
    )
  })
})
