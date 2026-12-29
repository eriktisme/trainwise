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
  storePeriodEndsAt: january(8),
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
  storePeriodEndsAt: null,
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

const RENEWED = {
  ...PAID,
  endsAt: january(15),
  periodStartsAt: january(8),
  storePeriodEndsAt: january(15),
}

describe('the history of a subscription', () => {
  it('has each change once, and a time only where RevenueCat gives it', async () => {
    expect(
      await historyAfter(
        'user_subscribes',
        [2, { ...PAID, kind: 'trial', onTrial: true }],
        [9, RENEWED],
        [10, { ...RENEWED, renews: false }],
        [16, { ...OVER, endsAt: january(15), storePeriodEndsAt: january(15) }]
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
        [
          9,
          {
            ...PAID,
            kind: 'grace period',
            endsAt: january(24),
            storePeriodEndsAt: january(24),
          },
        ],
        [25, { ...OVER, storePeriodEndsAt: january(8) }]
      )
    ).toEqual([
      ['subscription started', january(1)],
      ['subscription ended', january(24)],
    ])
    expect(await historyAfter('user_granted', [2, GRANTED], [9, OVER])).toEqual(
      []
    )
  })

  it("follows the store's own period while granted days run beside it", async () => {
    const endsAt = january(90)

    expect(
      await historyAfter(
        'user_granted_beside',
        [2, PAID],
        [5, { ...PAID, endsAt }],
        [9, { ...RENEWED, endsAt }],
        [91, { ...OVER, endsAt, storePeriodEndsAt: january(15) }]
      )
    ).toEqual([
      ['subscription started', january(1)],
      ['subscription renewed', january(8)],
      ['subscription ended', january(15)],
    ])
    expect(
      await historyAfter(
        'user_buys_early',
        [2, { ...GRANTED, endsAt }],
        [5, { ...PAID, endsAt, periodStartsAt: january(4) }]
      )
    ).toEqual([['subscription started', january(4)]])
  })

  it('says a refund was learned of, at the end the Entitlement gives', async () => {
    expect(
      await historyAfter(
        'user_refunded',
        [2, PAID],
        [5, { ...OVER, endsAt: january(5) }]
      )
    ).toEqual([
      ['subscription started', january(1)],
      ['subscription ended', null],
    ])
    expect(
      await asOwner(
        ownerUrl,
        `select h.recorded_at = e.ends_at as same from athletes.account_history h
         join athletes.entitlements e using (athlete_id)
         join athletes.athletes a on a.id = h.athlete_id
         where a.user_id = 'user_refunded' and h.kind = 'subscription ended'`
      )
    ).toEqual([{ same: true }])
  })

  it("tells a change of plan from a renewal, and neither from a row without the period's end", async () => {
    expect(
      await historyAfter(
        'user_changes_plan',
        // Stored before the period's end was.
        [2, { ...PAID, storePeriodEndsAt: null }],
        [3, PAID],
        [9, { ...RENEWED, billing: 'yearly' }]
      )
    ).toEqual([
      ['subscription started', january(1)],
      ['subscription plan changed', january(8)],
    ])
  })
})
