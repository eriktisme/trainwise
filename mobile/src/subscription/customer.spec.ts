import { describe, expect, it } from 'vitest'

import { buyAs, type StoreSdk } from './customer'

const KEY = 'appl_test'

// As the iOS SDK does it: configuring as it was last configured hands back what is there, whoever it buys as by then.
const phone = (configure = true) => {
  let configured: string | undefined
  let buyer: string | undefined
  const sdk: StoreSdk = {
    isConfigured: async () => buyer !== undefined,
    getAppUserID: async () => buyer ?? '',
    configure: ({ appUserID }) => {
      if (buyer !== undefined && (!configure || configured === appUserID))
        return
      configured = buyer = appUserID ?? '$RCAnonymousID:1'
    },
  }
  return { sdk, buyer: () => buyer }
}

describe('who the store sells to', () => {
  it('is the Athlete signed in, also the first one again after another was erased', async () => {
    const { sdk, buyer } = phone()
    for (const id of ['athlete-a', 'athlete-b', 'athlete-a']) {
      await buyAs(sdk, KEY, id)
      expect(buyer()).toBe(id)
    }
  })

  it('is never another Athlete: nothing is bought when the store stays on them', async () => {
    const { sdk } = phone(false)
    await buyAs(sdk, KEY, 'athlete-a')
    await expect(buyAs(sdk, KEY, 'athlete-b')).rejects.toThrow()
  })
})
