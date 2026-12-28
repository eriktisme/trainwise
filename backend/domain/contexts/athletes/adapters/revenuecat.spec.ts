import { afterEach, expect, it, vi } from 'vitest'

import {
  FAKE_REVENUECAT_KEY,
  FAKE_REVENUECAT_PROJECT,
  fakeRevenueCat,
} from '@/tests/fake-revenuecat/app'

import { blockRevenueCatCustomer, readRevenueCat } from './revenuecat'

const SETTINGS = {
  apiUrl: 'https://revenuecat.test',
  projectId: FAKE_REVENUECAT_PROJECT,
  apiKey: FAKE_REVENUECAT_KEY,
  productIds: { monthly: 'prodmonthly', yearly: 'prodyearly' },
}

afterEach(() => vi.unstubAllGlobals())

it('waits as long as RevenueCat asks while the customer is locked, rather than give the read up', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      { type: 'resource_locked_error', backoff_ms: 45_500 },
      { status: 423 }
    )
  )
  expect(await readRevenueCat(SETTINGS, 'athlete', new Date())).toEqual({
    outcome: 'unavailable',
    retryAfterSeconds: 46,
  })
})

it('finishes blocking an ID for an Athlete RevenueCat never knew, and when it is done twice', async () => {
  const fake = fakeRevenueCat()
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) =>
    fake.request(url.pathname, init)
  )

  for (const outcome of ['blocked', 'already blocked'])
    expect(await blockRevenueCatCustomer(SETTINGS, 'athlete')).toEqual({
      outcome,
    })
})

it.each([401, 403])(
  'never counts a customer as deleted when RevenueCat refuses TrainWise with %i',
  async (status) => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status }))

    await expect(
      blockRevenueCatCustomer(SETTINGS, 'athlete')
    ).rejects.toMatchObject({ name: 'RevenueCatRefused', status })
  }
)
