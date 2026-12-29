import type { RevenueCatNow } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { disagreement, orNone } from './words'

describe('the warning on the Subscription tab', () => {
  it('stays away while nothing differs, and names all that does', () => {
    const read = (
      differences: Extract<RevenueCatNow, { outcome: 'read' }>['differences']
    ): RevenueCatNow => ({
      outcome: 'read',
      entitlement: orNone(null),
      differences,
    })

    expect(disagreement(read([]))).toBeNull()
    expect(disagreement(read(['end', 'billing', 'renewal']))).toBe(
      'Both give access, but they disagree on when it ends, the plan and whether it renews.'
    )
  })
})
