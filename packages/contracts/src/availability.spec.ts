import { describe, expect, it } from 'vitest'

import { SetAvailability, Weekday } from './availability'

const everyDay = Weekday.options

const fullWeek = {
  hoursPerWeek: 10,
  preferredDays: everyDay.map((day) => ({
    day,
    times: ['morning', 'midday', 'evening'],
  })),
  doubleDays: everyDay,
  gymAccess: true,
}

describe('SetAvailability', () => {
  it('takes every day, every time of day and every double day', () => {
    expect(SetAvailability.safeParse(fullWeek).success).toBe(true)
  })

  it.each([
    [
      'more than seven preferred days',
      {
        preferredDays: [
          ...fullWeek.preferredDays,
          { day: 'monday', times: ['morning'] },
        ],
      },
    ],
    [
      'more than three times in a day',
      {
        preferredDays: [
          { day: 'monday', times: ['morning', 'midday', 'evening', 'morning'] },
        ],
      },
    ],
    ['more than seven double days', { doubleDays: [...everyDay, 'monday'] }],
  ])('refuses %s', (_, change) => {
    expect(SetAvailability.safeParse({ ...fullWeek, ...change }).success).toBe(
      false
    )
  })
})
