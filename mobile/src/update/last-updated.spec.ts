import { describe, expect, it } from 'vitest'

import { describeLastUpdated, statusLineOf } from './last-updated'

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
    ).toBe('Updated Tue 1 Dec at 18:02')
    expect(
      describeLastUpdated(
        { updatedAt: new Date(2025, 11, 31, 23, 0), failure: null },
        now
      )
    ).toBe('Updated 31 December 2025')
  })

  it('says it is offline, and still how old what it shows is', () => {
    expect(
      describeLastUpdated(
        { updatedAt: new Date(2026, 11, 6, 18, 2), failure: 'offline' },
        now
      )
    ).toBe('No connection · updated yesterday at 18:02')
  })

  it('says when the phone has never caught up', () => {
    expect(describeLastUpdated(undefined, now)).toBe('Not updated yet')
    expect(
      describeLastUpdated({ updatedAt: null, failure: 'failed' }, now)
    ).toBe('Could not update')
  })
})

describe('describeLastUpdated while changes wait to send', () => {
  const caughtUp = { updatedAt: new Date(2026, 11, 7, 7, 5), failure: null }

  it('says they are saving, then goes back to when it updated once they are sent', () => {
    expect(describeLastUpdated(caughtUp, now, 1)).toMatch(/^Saving 1 change/)
    expect(describeLastUpdated(caughtUp, now, 0)).toBe('Updated at 07:05')
  })

  it('says it is offline rather than saving when they cannot go', () => {
    expect(
      describeLastUpdated({ ...caughtUp, failure: 'offline' }, now, 2)
    ).toBe('No connection · updated at 07:05')
  })
})

describe('statusLineOf', () => {
  const today = { updatedAt: new Date(2026, 11, 7, 7, 5), failure: null }

  it('says nothing while nothing is wrong, however old the data is', () => {
    expect(statusLineOf(today)).toBeUndefined()
    expect(statusLineOf(undefined)).toBeUndefined()
    expect(
      statusLineOf({ updatedAt: new Date(2026, 11, 6, 18, 2), failure: null })
    ).toBeUndefined()
  })

  it('names a problem without a time', () => {
    expect(statusLineOf({ ...today, failure: 'offline' })).toEqual({
      line: 'No connection',
      problem: true,
    })
    expect(statusLineOf({ ...today, failure: 'failed' })?.line).toBe(
      'Could not update'
    )
  })

  it('says changes are saving once that wait shows, unless they cannot go', () => {
    expect(statusLineOf(today, { count: 2, stage: 'shown' })?.line).toBe(
      'Saving 2 changes…'
    )
    expect(
      statusLineOf(
        { ...today, failure: 'offline' },
        { count: 2, stage: 'shown' }
      )?.line
    ).toBe('No connection')
  })

  it('says nothing of a change that sends before its wait shows, so the screen does not jump', () => {
    expect(statusLineOf(today, { count: 1, stage: 'hidden' })).toBeUndefined()
  })

  it('keeps a shown line a moment after the last change has gone, so it never blinks', () => {
    expect(statusLineOf(today, { count: 0, stage: 'shown' })).toBeDefined()
  })
})
