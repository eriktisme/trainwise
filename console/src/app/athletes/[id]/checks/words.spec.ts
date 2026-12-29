import type { AthleteChecks } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { shownChecks } from './words'

const CHECKS: AthleteChecks = {
  coach: {
    outcome: 'pass',
    on: true,
    withoutAccess: false,
    spentMicros: 9_999_999,
    capMicros: 10_000_000,
    highestCapMicros: 15_000_000,
    resetsOn: '2027-01-01',
  },
  activities: { outcome: 'could not check', why: 'timed out' },
  delivery: { outcome: 'could not check', why: 'nothing sent' },
  plan: {
    outcome: 'fail',
    acceptedAt: null,
    draftWaitingSince: '2026-12-20T14:02:00.000Z',
  },
  access: {
    outcome: 'pass',
    kind: 'granted',
    store: null,
    endsAt: '2027-03-31T00:00:00.000Z',
    renews: false,
    renewalDue: false,
  },
}

describe('the checks in words', () => {
  it('put what fails first, then what has no answer', () => {
    expect(shownChecks(CHECKS).map(({ name }) => name)).toEqual([
      'Season Plan',
      'Activities',
      'Delivery',
      'Coach',
      'Access',
    ])
  })

  it('never say a subscription renews, or runs until, a time already past', () => {
    for (const renews of [true, false]) {
      const [access] = shownChecks({
        ...CHECKS,
        access: {
          outcome: 'pass',
          kind: 'paid',
          store: 'app store',
          endsAt: '2026-12-29T08:00:00.000Z',
          renews,
          renewalDue: true,
        },
      }).filter(({ check }) => check === 'access')

      expect(access?.evidence.join()).toMatch(/29 Dec 2026, 08:00:00 UTC/)
      expect(access?.evidence.join()).not.toMatch(/which renews|until/)
    }
  })

  it('never round spend up to a Spend Cap not reached', () => {
    const coach = shownChecks(CHECKS).find(({ name }) => name === 'Coach')

    expect(coach?.evidence[0]).toMatch(/^\$9\.99 of \$10\.00 .* 1 January/)
  })
})
