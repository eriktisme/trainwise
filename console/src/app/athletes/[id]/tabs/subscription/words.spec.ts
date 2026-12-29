import type { RevenueCatNow } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { disagreement, notCompared, orNone } from './words'

describe('the Subscription tab', () => {
  it('warns only of a difference in what RevenueCat answered', () => {
    const silent: readonly RevenueCatNow[] = [
      { outcome: 'customer not found' },
      { outcome: 'unavailable', why: 'slow' },
      { outcome: 'failed' },
      { outcome: 'not asked' },
    ]
    const read = (
      differences: Extract<RevenueCatNow, { outcome: 'read' }>['differences']
    ): RevenueCatNow => ({
      outcome: 'read',
      entitlement: orNone(null),
      differences,
    })

    for (const now of silent) {
      expect(disagreement(now)).toBeNull()
      expect(notCompared(now)).not.toBeNull()
    }
    expect(disagreement(read([]))).toBeNull()
    expect(disagreement(read(['end', 'billing', 'renewal']))).toBe(
      'Both give access, but they disagree on when it ends, the plan and whether it renews.'
    )
  })
})
