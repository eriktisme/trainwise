import type { RevenueCatNow } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { accessWords, disagreement, leewayWords, orNone } from './words'

describe('the warning on the Subscription tab', () => {
  it('stays away while nothing differs, and names all that does', () => {
    const read = (
      differences: Extract<RevenueCatNow, { outcome: 'read' }>['differences']
    ): RevenueCatNow => ({
      outcome: 'read',
      entitlement: orNone(null),
      sandbox: false,
      differences,
    })

    expect(disagreement(read([]))).toBeNull()
    expect(disagreement(read(['end', 'billing', 'renewal']))).toContain(
      'Both give access, but they disagree on when it ends, the plan and whether it renews.'
    )
  })
})

describe('access in words', () => {
  it('says only that nothing is stored, since RevenueCat may know of a subscription', () => {
    expect(accessWords({ active: false, from: 'none', endsAt: null })).toBe(
      'No, nothing TrainWise stored gives them access'
    )
  })

  it('promises no renewal of a cancelled subscription in its last hour', () => {
    expect(leewayWords({ renews: true })).toContain('may still renew')
    expect(leewayWords({ renews: false })).toContain('not set to renew')
  })
})
