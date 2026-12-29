import { describe, expect, it } from 'vitest'

import {
  ENTITLEMENT_ID,
  FAKE_REVENUECAT_KEY,
  FAKE_REVENUECAT_PROJECT,
  fakeRevenueCat,
  PRODUCTS,
  type SubscriberState,
} from './app'

const CUSTOMER = `/v2/projects/${FAKE_REVENUECAT_PROJECT}/customers/athlete-1`
const DAY_MS = 24 * 60 * 60 * 1000

interface Customer {
  readonly active_entitlements: {
    readonly items: readonly {
      readonly entitlement_id: string
      readonly expires_at: number
    }[]
  }
}

interface Subscriptions {
  readonly items: readonly {
    readonly id: string
    readonly status: string
    readonly gives_access: boolean
    readonly store: string
    readonly product_id: string | null
    readonly current_period_ends_at: number
  }[]
  readonly next_page: string | null
}

const start = () => {
  const fake = fakeRevenueCat()
  const call = (path: string, method = 'GET', body?: unknown) =>
    fake.request(path, {
      method,
      headers: { Authorization: `Bearer ${FAKE_REVENUECAT_KEY}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const entitlements = async () =>
    ((await (await call(CUSTOMER)).json()) as Customer).active_entitlements
      .items
  const list = async (path = `${CUSTOMER}/subscriptions`) =>
    (await (await call(path)).json()) as Subscriptions
  const set = (state: SubscriberState, product?: string) =>
    call('/_fake/revenuecat/subscribers/athlete-1', 'POST', { state, product })
  const grant = (endsAt: number) =>
    call(`${CUSTOMER}/actions/grant_entitlement`, 'POST', {
      entitlement_id: ENTITLEMENT_ID,
      expires_at: endsAt,
    })
  return { fake, call, entitlements, list, set, grant }
}

describe('the fake RevenueCat', () => {
  it.each([
    ['trial', 'trialing', true],
    ['active', 'active', true],
    ['in grace period', 'in_grace_period', true],
    ['expired', 'expired', false],
    ['refunded', 'expired', false],
  ] as const)(
    'reads back a subscriber who is %s',
    async (state, status, access) => {
      const { entitlements, list, set } = start()

      await set(state)

      expect((await list()).items).toMatchObject([
        { status, gives_access: access, store: 'app_store' },
      ])
      expect(await entitlements()).toHaveLength(access ? 1 : 0)
    }
  )

  it('keeps access until the grace period ends, not the period', async () => {
    const { entitlements, list, set } = start()

    await set('in grace period')

    const [subscription] = (await list()).items
    const [entitlement] = await entitlements()
    expect(entitlement?.expires_at).toBe(
      (subscription?.current_period_ends_at ?? 0) + 16 * DAY_MS
    )
  })

  it('keeps one subscription when a trial turns into a paid one', async () => {
    const { list, set } = start()
    await set('trial')
    const [trial] = (await list()).items

    await set('active', 'trainwise.yearly')

    expect((await list()).items).toMatchObject([
      { id: trial?.id, product_id: PRODUCTS['trainwise.yearly'].id },
    ])
  })

  it('lists the ended subscription beside the new one, a page at a time', async () => {
    const { list, set } = start()
    await set('active')
    await set('active', 'trainwise.yearly')

    const first = await list(`${CUSTOMER}/subscriptions?limit=1`)
    const second = await list(first.next_page ?? '')

    expect(first.items).toMatchObject([{ status: 'expired' }])
    expect(second.items).toMatchObject([{ status: 'active' }])
    expect(second.next_page).toBeNull()
  })

  it('gives access through a granted entitlement until its end, once', async () => {
    const { call, entitlements, list, grant } = start()
    await call(`/v2/projects/${FAKE_REVENUECAT_PROJECT}/customers`, 'POST', {
      id: 'athlete-1',
    })
    const endsAt = Date.now() + DAY_MS

    const statuses = [
      (await grant(endsAt)).status,
      (await grant(endsAt + 60_000)).status,
    ]

    expect(statuses).toEqual([201, 201])
    expect(await entitlements()).toMatchObject([
      { entitlement_id: ENTITLEMENT_ID, expires_at: endsAt },
    ])
    expect((await list()).items).toMatchObject([
      { store: 'promotional', product_id: null },
    ])
  })

  it('does not know a customer nobody made, even to grant to', async () => {
    const { call, grant } = start()

    expect((await call(CUSTOMER)).status).toBe(404)
    expect((await grant(Date.now() + DAY_MS)).status).toBe(404)
  })

  it('still finds a blocked customer once, as the deletion is queued, and never makes one again', async () => {
    const { call, set } = start()
    await set('active')
    const customers = CUSTOMER.replace('/athlete-1', '')

    const statuses = [
      (await call(`${customers}/blocked_customers/athlete-1`, 'POST')).status,
      (await call(CUSTOMER)).status,
      (await call(CUSTOMER)).status,
      (await set('active')).status,
      (await call(customers, 'POST', { id: 'athlete-1' })).status,
      (await call(CUSTOMER)).status,
    ]

    expect(statuses).toEqual([200, 200, 404, 409, 422, 404])
  })

  it('refuses a request without the key, or for another project', async () => {
    const { fake, call } = start()

    expect((await fake.request(CUSTOMER)).status).toBe(401)
    expect((await call('/v2/projects/other/customers/athlete-1')).status).toBe(
      403
    )
  })
})
