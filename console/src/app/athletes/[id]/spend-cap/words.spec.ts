import { describe, expect, it } from 'vitest'

import { lossWords, raisesOf } from './words'

const spend = (spent: number, cap: number) => ({
  spentMicros: spent * 1_000_000,
  capMicros: cap * 1_000_000,
  highestCapMicros: 15_000_000,
  resetsOn: '2027-01-01',
})

const dollarsOf = (spent: number, cap: number) =>
  raisesOf(spend(spent, cap)).map((micros) => micros / 1_000_000)

describe('raising the Spend Cap', () => {
  it('offers only caps above theirs that would let the Coach answer, up to the highest', () => {
    expect(dollarsOf(9.9, 10)).toEqual([11, 12, 13, 14, 15])
    expect(dollarsOf(12, 10)).toEqual([13, 14, 15])
    expect(dollarsOf(16, 10)).toEqual([])
    expect(dollarsOf(3, 15)).toEqual([])
  })

  it('says before it is confirmed that it is a loss, what they cost so far and the new cap', () => {
    expect(lossWords(spend(9.879, 10), 12_000_000)).toMatch(
      /loss on this Athlete.*\$9\.87 so far.*up to \$12\.00 instead of \$10\.00 until 1 January/
    )
  })
})
