import { describe, expect, it } from 'vitest'

import { type EntitledSubscription, entitlementFrom } from './entitlement'

const NOW = new Date('2027-01-05T10:00:00Z')
const days = (count: number) => new Date(NOW.getTime() + count * 86_400_000)

const subscription = (
  given: Partial<EntitledSubscription> = {}
): EntitledSubscription => ({
  givesAccess: true,
  status: 'active',
  store: 'app_store',
  productId: 'prodmonthly',
  billing: 'monthly',
  periodEndsAt: days(20),
  periodStartsAt: null,
  renewal: 'will_renew',
  ...given,
})

describe('an Entitlement read from RevenueCat', () => {
  it('goes on through the 16 days of a grace period, though the period paid for has ended', () => {
    const inGrace = subscription({
      status: 'in_grace_period',
      periodEndsAt: days(-1),
    })

    for (const said of [undefined, days(-1), days(15)])
      expect(entitlementFrom([inGrace], said, NOW)).toMatchObject({
        active: true,
        kind: 'grace period',
        endsAt: days(15),
      })
  })

  it('ends a refunded one when it is read, not when its period would have', () => {
    expect(
      entitlementFrom([subscription({ givesAccess: false })], undefined, NOW)
    ).toMatchObject({ active: false, endsAt: NOW, kind: null })
  })

  it('shows the store of a bought one beside a granted one that lasts longer', () => {
    const granted = subscription({
      store: 'promotional',
      productId: null,
      billing: null,
      periodEndsAt: days(90),
      renewal: 'will_not_renew',
    })

    expect(
      entitlementFrom([granted, subscription()], days(90), NOW)
    ).toMatchObject({ kind: 'paid', store: 'app store', endsAt: days(90) })
    expect(entitlementFrom([granted], days(90), NOW)).toMatchObject({
      kind: 'granted',
      store: null,
      renews: false,
    })
  })
})
