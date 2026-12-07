import { describe, expect, it } from 'vitest'

import type { Availability } from '../domain/availability'
import { setAvailability } from './availability'
import type { AthletesAvailability } from './ports'

const inMemory = () => {
  const writes: Availability[] = []
  const port: AthletesAvailability = {
    read: async () => writes.at(-1),
    set: async (availability) => {
      writes.push(availability)
    },
  }
  return { port, writes }
}

const weekdayMornings: Availability = {
  hoursPerWeek: 6.5,
  preferredDays: [
    { day: 'saturday', times: ['morning', 'midday'] },
    { day: 'tuesday', times: ['evening'] },
  ],
  doubleDays: ['saturday'],
  gymAccess: true,
}

describe('setting Availability', () => {
  it('keeps it in the order of the week, and replaces it as a whole', async () => {
    const { port, writes } = inMemory()

    await setAvailability(port, weekdayMornings)
    const changed = await setAvailability(port, {
      ...weekdayMornings,
      hoursPerWeek: 4,
      gymAccess: false,
    })

    expect(changed).toEqual({ outcome: 'accepted' })
    expect(await port.read()).toEqual({
      hoursPerWeek: 4,
      preferredDays: [
        { day: 'tuesday', times: ['evening'] },
        { day: 'saturday', times: ['morning', 'midday'] },
      ],
      doubleDays: ['saturday'],
      gymAccess: false,
    })
    expect(writes).toHaveLength(2)
  })

  it('writes nothing when the same Availability arrives again, in any order', async () => {
    const { port, writes } = inMemory()

    await setAvailability(port, weekdayMornings)
    const repeated = await setAvailability(port, {
      ...weekdayMornings,
      preferredDays: weekdayMornings.preferredDays.toReversed(),
    })

    expect(repeated).toEqual({ outcome: 'accepted' })
    expect(writes).toHaveLength(1)
  })

  it.each<[string, Partial<Availability>, string]>([
    ['no hours', { hoursPerWeek: 0 }, 'hours out of range'],
    ['more than 40 hours', { hoursPerWeek: 40.5 }, 'hours out of range'],
    ['hours off the half-hour', { hoursPerWeek: 5.25 }, 'hours out of range'],
    [
      'no preferred day',
      { preferredDays: [], doubleDays: [] },
      'no preferred day',
    ],
    [
      'a day listed twice',
      {
        preferredDays: [
          { day: 'monday', times: ['morning'] },
          { day: 'monday', times: ['evening'] },
        ],
        doubleDays: [],
      },
      'listed twice',
    ],
    [
      'a time listed twice',
      {
        preferredDays: [{ day: 'monday', times: ['morning', 'morning'] }],
        doubleDays: [],
      },
      'listed twice',
    ],
    [
      'a day with no time',
      { preferredDays: [{ day: 'monday', times: [] }], doubleDays: [] },
      'day without time',
    ],
    [
      'a double day listed twice',
      { doubleDays: ['saturday', 'saturday'] },
      'listed twice',
    ],
    [
      'a double day that is not preferred',
      { doubleDays: ['sunday'] },
      'double day not preferred',
    ],
  ])('refuses %s, and keeps what was there', async (_, change, reason) => {
    const { port } = inMemory()
    await setAvailability(port, weekdayMornings)

    const answer = await setAvailability(port, {
      ...weekdayMornings,
      ...change,
    })

    expect(answer).toEqual({ outcome: 'refused', reason })
    expect((await port.read())?.hoursPerWeek).toBe(6.5)
  })
})
