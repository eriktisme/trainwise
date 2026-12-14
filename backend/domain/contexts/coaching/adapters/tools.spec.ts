import { describe, expect, it } from 'vitest'

import { coachTools } from './tools'

const [activities] = coachTools(
  () => Promise.reject(new Error('Only the input is read.')),
  () => {}
).filter(({ name }) => name === 'activities')

const refusal = (input: object) => {
  try {
    activities?.parse(input)
    return null
  } catch (error) {
    return String(error)
  }
}

describe('the activities tool', () => {
  it.each([
    [
      'a day it cannot read',
      { from: '1 December', until: '2026-12-14' },
      'YYYY-MM-DD',
    ],
    [
      'an end before its start',
      { from: '2026-12-14', until: '2026-12-01' },
      'before',
    ],
    [
      'more than 42 days',
      { from: '2026-10-01', until: '2026-12-14' },
      '42 days',
    ],
  ])('refuses %s, saying why', (_, input, why) => {
    expect(refusal(input)).toContain(why)
  })

  it('takes 42 days', () => {
    expect(refusal({ from: '2026-11-03', until: '2026-12-14' })).toBeNull()
  })
})
