import { describe, expect, it } from 'vitest'

import { coachTools } from './tools'

const [activities] = coachTools(
  () => Promise.reject(new Error('Only the input is read.')),
  () => {},
  new Date(),
  '019b1d2e-0000-7000-8000-000000000000'
).filter(({ name }) => name === 'activities')

const takes = (input: object) => {
  try {
    activities?.parse(input)
    return true
  } catch {
    return false
  }
}

describe('the activities tool', () => {
  it.each([
    ['a day it cannot read', { from: '1 December', until: '2026-12-14' }],
    ['an end before its start', { from: '2026-12-14', until: '2026-12-01' }],
    ['days 43 apart', { from: '2026-11-01', until: '2026-12-14' }],
  ])('refuses %s', (_, input) => {
    expect(takes(input)).toBe(false)
  })

  it('takes days 42 apart, as its description says', () => {
    expect(takes({ from: '2026-11-02', until: '2026-12-14' })).toBe(true)
  })
})
