import { describe, expect, it } from 'vitest'

import { reachesBack } from './sync-wellness'

const YEAR = { oldest: '2025-12-11', newest: '2026-12-11' }
const night = (day: string) => ({ day, measures: { 'sleep duration': 26_100 } })

describe("the Import's history of wellness", () => {
  it('reads the year before only while the wellness reaches into the first month of this one', () => {
    expect(reachesBack(YEAR, [night('2025-12-20'), night('2026-12-10')])).toBe(
      true
    )
    // A watch first worn in the spring: nothing before it to read.
    expect(reachesBack(YEAR, [night('2026-04-02'), night('2026-12-10')])).toBe(
      false
    )
    // A day Intervals.icu lists with nothing in it is no wellness.
    expect(reachesBack(YEAR, [{ day: '2025-12-12', measures: {} }])).toBe(false)
  })
})
