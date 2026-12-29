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

  it('marks what went wrong: a lost Connection, and a Delivery that never finished', () => {
    const provider = 'hevy'
    expect(
      said({ kind: 'connection', provider, became: 'lost' })
    ).toMatchObject({ detail: 'Lost', flag: 'wrong' })
    expect(
      said({
        kind: 'delivery',
        provider,
        date: '2026-12-29',
        goalEvent: false,
        status: 'stopped',
        failure: null,
        wrong: true,
      })
    ).toMatchObject({ detail: 'Never finished', flag: 'wrong' })
  })

  it('never passes off when TrainWise learned of a change as when it happened', () => {
    const detail = (learned: boolean) =>
      said({ kind: 'subscription', became: 'renewal off', learned }).detail

    expect(detail(true)).toBe('When TrainWise learned of it')
    expect(detail(false)).toBeNull()
  })

  it('gives the year of an Activity, which an Import may bring in long after', () => {
    expect(
      said({
        kind: 'activity',
        date: '2017-12-20',
        sport: 'running',
        unmatched: false,
      }).what
    ).toBe('Run of 20 December 2017 arrived')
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
