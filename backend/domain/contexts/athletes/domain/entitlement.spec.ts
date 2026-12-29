import type { ConsoleEntitlement } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  differencesBetween,
  type EntitledSubscription,
  entitlementFrom,
} from './entitlement'

const NOW = new Date('2027-01-05T10:00:00Z')
const days = (count: number) => new Date(NOW.getTime() + count * 86_400_000)

const subscription = (
  given: Partial<EntitledSubscription> = {}
): EntitledSubscription => ({
  givesAccess: true,
  status: 'active',
  store: 'app_store',
  sandbox: false,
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
    ).toMatchObject({
      kind: 'paid',
      store: 'app store',
      endsAt: days(90),
      storePeriodEndsAt: days(20),
    })
    expect(entitlementFrom([granted], days(90), NOW)).toMatchObject({
      kind: 'granted',
      store: null,
      renews: false,
    })
  })
})

describe('what is stored beside what RevenueCat says now', () => {
  const held = (
    given: Partial<ConsoleEntitlement> = {}
  ): ConsoleEntitlement => ({
    active: true,
    endsAt: days(20).toISOString(),
    kind: 'paid',
    store: 'app store',
    billing: 'monthly',
    renews: true,
    ...given,
  })
  const ended = held({ active: false, kind: null, renews: false })
  const minutesAgo = (count: number) =>
    new Date(NOW.getTime() - count * 60_000).toISOString()

  it('differs in whether it gives access, either way round', () => {
    expect(differencesBetween(null, held(), NOW)).toEqual(['access'])
    expect(differencesBetween(held(), ended, NOW)).toEqual(['access'])
  })

  it('does not differ in the hour a store gets to renew, and does after it', () => {
    const due = (minutes: number) => held({ endsAt: minutesAgo(minutes) })

    for (const said of [held(), ended])
      expect(differencesBetween(due(59), said, NOW)).toEqual([])
    expect(differencesBetween(due(60), held(), NOW)).toEqual(['access'])
  })

  it('does not differ when neither gives access, however each ended', () => {
    for (const stored of [null, held({ endsAt: minutesAgo(90) })])
      expect(differencesBetween(stored, ended, NOW)).toEqual([])
  })

  it('names each detail that differs while both give access', () => {
    expect(differencesBetween(held(), held(), NOW)).toEqual([])
    expect(
      differencesBetween(
        held(),
        held({ billing: 'yearly', endsAt: days(300).toISOString() }),
        NOW
      )
    ).toEqual(['end', 'billing'])
  })
})
