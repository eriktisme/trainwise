import { describe, expect, it } from 'vitest'

import { askEach } from './asks'
import { reachedMatchingHour } from './matching'

describe('the hourly run', () => {
  it("asks for an Athlete's matching at the first run after 04:00 where they are, and only then", () => {
    // 04:00 in Amsterdam in winter is 03:00 UTC.
    const runs = [
      '2027-01-05T02:00:00Z',
      '2027-01-05T03:00:00Z',
      '2027-01-05T04:00:00Z',
    ].map((at) => reachedMatchingHour(new Date(at), 'Europe/Amsterdam'))

    expect(runs).toEqual([false, true, false])
  })

  it('finds 04:00 in a zone a quarter of an hour off the hour', () => {
    // Kathmandu is 5:45 ahead, so its 04:00 is 22:15 UTC, between two hourly runs.
    expect(
      reachedMatchingHour(new Date('2027-01-04T23:00:00Z'), 'Asia/Kathmandu')
    ).toBe(true)
  })
})

describe('asking each Athlete', () => {
  it("asks the others when one Athlete's ask fails, and hands on the failure", async () => {
    const failures: unknown[] = []
    const asks = ['a', 'b', 'c'].map((athleteId) => ({
      athleteId,
      key: athleteId,
    }))

    const asked = await askEach(
      asks,
      async ({ athleteId }) => {
        if (athleteId === 'b') throw new Error('A connection dropped.')
        return true
      },
      (error) => failures.push(error)
    )

    expect(asked).toBe(2)
    expect(failures).toHaveLength(1)
  })
})
