import { describe, expect, it } from 'vitest'

import { countdown, reasonWords } from './words'

describe('the health data tab', () => {
  it('reads a reason with its values, whatever the engine calls it', () => {
    expect(
      reasonWords({
        code: 'pain-eased',
        params: {
          area: 'shin-calf',
          until: '2026-12-26',
          withSport: 'cycling',
        },
      })
    ).toBe(
      'Pain eased (area: shin calf, until: 26 December 2026, with sport: cycling)'
    )
    expect(reasonWords({ code: 'rest-if-unwell', params: {} })).toBe(
      'Rest if unwell'
    )
  })

  it('counts down in minutes and seconds', () => {
    expect([countdown(900), countdown(65)]).toEqual(['15:00', '1:05'])
  })
})
