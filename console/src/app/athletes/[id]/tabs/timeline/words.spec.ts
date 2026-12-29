import { describe, expect, it } from 'vitest'

import { said } from './words'

describe('an event on the Timeline', () => {
  it('says why is behind the gate for a change that has a reason, and only when it was drafted', () => {
    const gated = (
      of: 'first plan' | 'draft' | 'proposal',
      became: 'drafted' | 'accepted'
    ) => said({ kind: 'plan', of, became }).gated

    expect(gated('proposal', 'drafted')).toBe(true)
    expect(gated('draft', 'drafted')).toBe(true)
    expect(gated('first plan', 'drafted')).toBe(false)
    expect(gated('proposal', 'accepted')).toBe(false)
  })

  it('never shows a Coach turn that cost something as free, nor a running one as settled', () => {
    const cost = (costMicros: number, heldMicros = 0) =>
      said({ kind: 'coach', costMicros, heldMicros }).detail

    expect(cost(0)).toBe('no cost')
    expect(cost(4_000)).toBe('less than $0.01')
    expect(cost(31_000)).toBe('$0.03')
    expect(cost(10_000, 50_000)).toBe('at most $0.06, not settled yet')
  })
})
