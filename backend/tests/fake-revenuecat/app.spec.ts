import { describe, expect, it } from 'vitest'

import {
  FAKE_REVENUECAT_KEY,
  fakeRevenueCat,
  type SubscriberState,
} from './app'

const CUSTOMER = '/v1/subscribers/athlete-1'

interface Info {
  readonly request_date_ms: number
  readonly subscriber: {
    readonly entitlements: {
      readonly trainwise?: {
        readonly expires_date: string
        readonly grace_period_expires_date: string | null
        readonly product_identifier: string
      }
    }
    readonly subscriptions: Readonly<
      Record<
        string,
        { readonly period_type: string; readonly refunded_at: string | null }
      >
    >
  }
}

const start = () => {
  const fake = fakeRevenueCat()
  const call = (path: string, method = 'GET', body?: unknown) =>
    fake.request(path, {
      method,
      headers: { Authorization: `Bearer ${FAKE_REVENUECAT_KEY}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const read = async () => (await (await call(CUSTOMER)).json()) as Info
  const set = (state: SubscriberState, product?: string) =>
    call('/_fake/revenuecat/subscribers/athlete-1', 'POST', { state, product })
  return { fake, call, read, set }
}

/** Whether the entitlement gives access, as RevenueCat's docs say to work it out. */
const hasAccess = ({ request_date_ms: now, subscriber }: Info): boolean => {
  const { trainwise } = subscriber.entitlements
  if (trainwise === undefined) return false
  return (
    Date.parse(trainwise.grace_period_expires_date ?? trainwise.expires_date) >
    now
  )
}

describe('the fake RevenueCat', () => {
  it.each([
    ['trial', true, 'trial'],
    ['active', true, 'normal'],
    ['in grace period', true, 'normal'],
    ['expired', false, 'normal'],
    ['refunded', false, 'normal'],
  ] as const)(
    'reads back a subscriber who is %s',
    async (state, access, period) => {
      const { read, set } = start()

      await set(state)

      const info = await read()
      const subscription = info.subscriber.subscriptions['trainwise.monthly']
      expect(hasAccess(info)).toBe(access)
      expect(subscription?.period_type).toBe(period)
      expect(subscription?.refunded_at != null).toBe(state === 'refunded')
    }
  )

  it('replaces the monthly subscription when the yearly one is bought', async () => {
    const { read, set } = start()
    await set('trial')

    await set('active', 'trainwise.yearly')

    expect(Object.keys((await read()).subscriber.subscriptions)).toEqual([
      'trainwise.yearly',
    ])
  })

  it('keeps access through a granted entitlement after the subscription expired', async () => {
    const { call, read, set } = start()
    await set('expired')

    const granted = await call(
      `${CUSTOMER}/entitlements/trainwise/promotional`,
      'POST',
      { end_time_ms: Date.now() + 60_000 }
    )

    expect(granted.status).toBe(201)
    expect(hasAccess(await read())).toBe(true)
  })

  it('forgets a deleted customer, and answers 404 the second time', async () => {
    const { call, read, set } = start()
    await set('active')

    const statuses = [
      (await call(CUSTOMER, 'DELETE')).status,
      (await call(CUSTOMER, 'DELETE')).status,
    ]

    expect(statuses).toEqual([200, 404])
    expect((await read()).subscriber.entitlements).toEqual({})
  })

  it('refuses a request without the secret API key', async () => {
    const { fake } = start()

    expect((await fake.request(CUSTOMER)).status).toBe(401)
  })
})
