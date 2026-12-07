import { describe, expect, it } from 'vitest'

import { describeLastUpdated } from './last-updated'

// Local times, as a person reads them on their phone.
const now = new Date(2026, 11, 7, 9, 30)

describe('describeLastUpdated', () => {
  it('says when the phone last caught up, as a clock time', () => {
    expect(
      describeLastUpdated(
        { updatedAt: new Date(2026, 11, 7, 7, 5), failure: null },
        now
      )
    ).toBe('Updated at 07:05')
  })

  it('names the day once it is no longer today', () => {
    expect(
      describeLastUpdated(
        { updatedAt: new Date(2026, 11, 6, 18, 2), failure: null },
        now
      )
    ).toBe('Updated yesterday at 18:02')
    expect(
      describeLastUpdated(
        { updatedAt: new Date(2026, 11, 1, 18, 2), failure: null },
        now
      )
    ).toBe('Updated 1 Dec at 18:02')
    expect(
      describeLastUpdated(
        { updatedAt: new Date(2025, 11, 31, 23, 0), failure: null },
        now
      )
    ).toBe('Updated 31 Dec 2025')
  })

  it('says it is offline, and still how old what it shows is', () => {
    expect(
      describeLastUpdated(
        { updatedAt: new Date(2026, 11, 6, 18, 2), failure: 'offline' },
        now
      )
    ).toBe('Offline · updated yesterday at 18:02')
  })

  it('says when the phone has never caught up', () => {
    expect(describeLastUpdated(undefined, now)).toBe('Not updated yet')
    expect(
      describeLastUpdated({ updatedAt: null, failure: 'failed' }, now)
    ).toBe('Could not update · not updated yet')
  })
})
