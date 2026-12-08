import { describe, expect, it } from 'vitest'

import { dayBeganSinceLastHour } from './matching'

describe('the hourly run', () => {
  it("asks for an Athlete's matching at the first run after their midnight, and only then", () => {
    // Midnight in Amsterdam in winter is 23:00 UTC the day before.
    const runs = [
      '2027-01-04T22:00:00Z',
      '2027-01-04T23:00:00Z',
      '2027-01-05T00:00:00Z',
    ].map((at) => dayBeganSinceLastHour(new Date(at), 'Europe/Amsterdam'))

    expect(runs).toEqual([false, true, false])
  })

  it('finds midnight in a zone a quarter of an hour off the hour', () => {
    // Kathmandu is 5:45 ahead, so its midnight falls between two hourly runs.
    expect(
      dayBeganSinceLastHour(new Date('2027-01-04T19:00:00Z'), 'Asia/Kathmandu')
    ).toBe(true)
  })
})
