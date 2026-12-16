import { describe, expect, it } from 'vitest'

import { sendsProductEvents } from './gate'

describe('whether product events are sent', () => {
  it('sends nothing from a release build once tracking is off for TrainWise', () => {
    expect(
      sendsProductEvents({ build: 'release', tracking: 'denied', real: true })
    ).toBe(false)
  })

  it('sends from a release build while tracking is allowed or was never asked about', () => {
    expect(
      sendsProductEvents({ build: 'release', tracking: 'granted', real: true })
    ).toBe(true)
    expect(
      sendsProductEvents({
        build: 'release',
        tracking: 'undetermined',
        real: true,
      })
    ).toBe(true)
  })

  it('always sends from a development build, whatever the setting', () => {
    expect(
      sendsProductEvents({
        build: 'development',
        tracking: 'denied',
        real: true,
      })
    ).toBe(true)
  })

  it('never sends for a Synthetic Athlete', () => {
    expect(
      sendsProductEvents({
        build: 'development',
        tracking: 'granted',
        real: false,
      })
    ).toBe(false)
  })
})
