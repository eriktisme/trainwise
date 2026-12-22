import { describe, expect, it } from 'vitest'

import { countdown } from './words'

describe('the health data tab', () => {
  it('counts down in minutes and seconds', () => {
    expect([countdown(900), countdown(65)]).toEqual(['15:00', '1:05'])
  })
})
