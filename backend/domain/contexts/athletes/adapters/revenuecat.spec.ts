import { afterEach, expect, it, vi } from 'vitest'

import { readRevenueCat } from './revenuecat'

afterEach(() => vi.unstubAllGlobals())

it('waits as long as RevenueCat asks while the customer is locked, rather than give the read up', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      { type: 'resource_locked_error', backoff_ms: 45_500 },
      { status: 423 }
    )
  )
  const settings = {
    apiUrl: 'https://revenuecat.test',
    projectId: 'proj',
    apiKey: 'sk',
    productIds: { monthly: 'prodmonthly', yearly: 'prodyearly' },
  }

  expect(await readRevenueCat(settings, 'athlete', new Date())).toEqual({
    outcome: 'unavailable',
    retryAfterSeconds: 46,
  })
})
