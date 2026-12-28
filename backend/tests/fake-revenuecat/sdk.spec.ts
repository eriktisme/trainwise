import { describe, expect, it } from 'vitest'

import { fakeRevenueCat } from './app'

const tokenOf = (transaction: object) =>
  `header.${Buffer.from(JSON.stringify(transaction)).toString('base64url')}.signature`

const TRIAL = tokenOf({
  productId: 'trainwise.yearly',
  originalTransactionId: '1',
  offerDiscountType: 'FREE_TRIAL',
})

const start = () => {
  const fake = fakeRevenueCat()
  const buy = (id: string, token: string) =>
    fake.request('/v1/receipts', {
      method: 'POST',
      body: JSON.stringify({ app_user_id: id, fetch_token: token }),
    })
  return { fake, buy }
}

describe("the fake RevenueCat's SDK endpoints", () => {
  it('start a trial from a transaction on the phone', async () => {
    const { fake, buy } = start()
    await buy('athlete-1', TRIAL)
    const seen = await fake.request('/v1/subscribers/athlete-1')
    expect(await seen.json()).toMatchObject({
      subscriber: {
        entitlements: { trainwise: { product_identifier: 'trainwise.yearly' } },
        subscriptions: { 'trainwise.yearly': { period_type: 'trial' } },
      },
    })
  })

  it('keep an active subscription with whoever bought it', async () => {
    const { buy } = start()
    await buy('athlete-1', TRIAL)
    const refused = await buy('athlete-2', TRIAL)
    expect(refused.status).toBe(400)
    expect(await refused.json()).toMatchObject({ code: 7102 })
  })
})
