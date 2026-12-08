import { describe, expect, it } from 'vitest'

import { dayIn, knownTimeZone } from './time-zone'

describe('a time zone', () => {
  it('is known by its IANA name', () => {
    expect(knownTimeZone('Europe/Amsterdam')).toBe('Europe/Amsterdam')
    expect(knownTimeZone('America/Argentina/Buenos_Aires')).toBe(
      'America/Argentina/Buenos_Aires'
    )
  })

  it('is refused when no runtime knows it, or it is only an offset', () => {
    expect(knownTimeZone('Mars/Olympus_Mons')).toBeUndefined()
    expect(knownTimeZone('+02:00')).toBeUndefined()
    expect(knownTimeZone('')).toBeUndefined()
  })

  it('puts a moment on the day it is there', () => {
    // A Monday 23:30 in UTC is already Tuesday in Amsterdam, and still Monday in Los Angeles.
    const at = new Date('2027-01-11T23:30:00Z')

    expect(dayIn(at, 'Europe/Amsterdam')).toBe('2027-01-12')
    expect(dayIn(at, 'America/Los_Angeles')).toBe('2027-01-11')
  })
})
