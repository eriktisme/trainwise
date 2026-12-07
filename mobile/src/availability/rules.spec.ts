import { describe, expect, it } from 'vitest'

import {
  type AvailabilityDraft,
  type AvailabilityEdit,
  editAvailability,
  STARTING_AVAILABILITY,
  whyRefused,
} from './rules'

const start: AvailabilityDraft = {
  availability: STARTING_AVAILABILITY,
  tried: false,
}

const after = (...edits: AvailabilityEdit[]) =>
  edits.reduce(editAvailability, start).availability

describe('the form for when the Athlete can train', () => {
  it('cannot be saved until a day has a time of day, as TrainWise refuses', () => {
    expect(whyRefused(after())).toBe('no preferred day')
    expect(
      whyRefused(after({ kind: 'time', day: 'monday', time: 'evening' }))
    ).toBeUndefined()
  })

  it('drops a day, and its second session, once its last time of day is taken off', () => {
    const availability = after(
      { kind: 'time', day: 'saturday', time: 'morning' },
      { kind: 'double', day: 'saturday' },
      { kind: 'time', day: 'saturday', time: 'morning' }
    )

    expect(availability.preferredDays).toEqual([])
    expect(availability.doubleDays).toEqual([])
  })

  it('offers two sessions only on a day already picked', () => {
    expect(after({ kind: 'double', day: 'sunday' }).doubleDays).toEqual([])
    expect(
      whyRefused({ ...after(), preferredDays: [], doubleDays: ['sunday'] })
    ).toBe('no preferred day')
    expect(
      whyRefused({
        ...STARTING_AVAILABILITY,
        preferredDays: [{ day: 'monday', times: ['morning'] }],
        doubleDays: ['sunday'],
      })
    ).toBe('double day not preferred')
  })

  it('keeps hours in half-hour steps between half an hour and 40', () => {
    const down = Array.from({ length: 20 }, () => ({
      kind: 'hours' as const,
      by: -1 as const,
    }))
    const up = Array.from({ length: 100 }, () => ({
      kind: 'hours' as const,
      by: 1 as const,
    }))

    expect(after({ kind: 'hours', by: 1 }).hoursPerWeek).toBe(6.5)
    expect(after(...down).hoursPerWeek).toBe(0.5)
    expect(after(...up).hoursPerWeek).toBe(40)
    expect(whyRefused({ ...after(), hoursPerWeek: 0 })).toBe(
      'hours out of range'
    )
  })

  it('lists days in the week and times in the day, whatever order they were tapped in', () => {
    const availability = after(
      { kind: 'time', day: 'friday', time: 'evening' },
      { kind: 'time', day: 'monday', time: 'evening' },
      { kind: 'time', day: 'monday', time: 'morning' }
    )

    expect(availability.preferredDays).toEqual([
      { day: 'monday', times: ['morning', 'evening'] },
      { day: 'friday', times: ['evening'] },
    ])
  })
})
