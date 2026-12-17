import { describe, expect, it } from 'vitest'

import { sendsProductEvents } from './gate'

describe('whether product events are sent', () => {
  it('sends nothing before the Athlete allows it', () => {
    expect(
      sendsProductEvents({ allowed: false, confirmed: false, real: true })
    ).toBe(false)
  })

  it('waits for TrainWise to have an Allow given offline', () => {
    expect(
      sendsProductEvents({ allowed: true, confirmed: false, real: true })
    ).toBe(false)
  })

  it('stops at once when the Athlete turns it off, before TrainWise hears', () => {
    expect(
      sendsProductEvents({ allowed: false, confirmed: true, real: true })
    ).toBe(false)
  })

  it('sends once the Athlete allowed it and TrainWise has the answer', () => {
    expect(
      sendsProductEvents({ allowed: true, confirmed: true, real: true })
    ).toBe(true)
  })

  it('never sends for a Synthetic Athlete', () => {
    expect(
      sendsProductEvents({ allowed: true, confirmed: true, real: false })
    ).toBe(false)
  })
})
