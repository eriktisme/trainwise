import { describe, expect, it } from 'vitest'

import {
  bestPower,
  type MeasuredActivity,
  paceAtHeartRate,
} from './performance'

// A Thursday, so this week is part done.
const TODAY = new Date(2026, 11, 10, 12)
const daysAgo = (days: number) => new Date(TODAY.getTime() - days * 86_400_000)

const run = (
  days: number,
  bands: [bpm: number, metersPerSecond: number, seconds?: number][]
): MeasuredActivity => ({
  sport: 'running',
  startedAt: daysAgo(days),
  best20MinutePower: null,
  paceByHeartRate: bands.map(([bpm, metersPerSecond, seconds = 600]) => ({
    bpm,
    seconds,
    metersPerSecond,
  })),
})

const ride = (days: number, watts: number | null): MeasuredActivity => ({
  sport: 'cycling',
  startedAt: daysAgo(days),
  best20MinutePower: watts,
  paceByHeartRate: null,
})

const ZONES = [
  { name: 'Z1', upTo: 128 },
  { name: 'Z2', upTo: 149 },
  { name: 'Z3', upTo: 160 },
]

describe("a run's pace at a heart rate", () => {
  it("is read at the top of Zone 2, and says how much faster it got since the range's first run", () => {
    const pace = paceAtHeartRate(
      [
        run(38, [[150, 3.0]]),
        // Far more time at 140 must not move it off Zone 2's top.
        run(10, [
          [140, 2.8, 3000],
          [150, 3.0],
        ]),
        run(2, [[150, 1000 / 290]]),
      ],
      ZONES,
      6,
      TODAY
    )

    expect(pace).toMatchObject({
      bpm: 150,
      // The last week pools the four up to it: 3.0 for 600 s and 3.448 for 600 s.
      shown: '5:10 /⁠km',
      change: '23 s faster since Mon 2 Nov',
    })
  })

  it('falls back to the band held longest when no run reached Zone 2, and is absent with no heart rate at all', () => {
    expect(
      paceAtHeartRate(
        [
          run(9, [
            [135, 2.6, 1200],
            [140, 2.8, 300],
          ]),
        ],
        ZONES,
        6,
        TODAY
      )
    ).toMatchObject({ bpm: 135, change: undefined })
    expect(
      paceAtHeartRate(
        [{ ...run(9, []), paceByHeartRate: null }],
        ZONES,
        6,
        TODAY
      )
    ).toBeUndefined()
  })
})

describe("a ride's best 20-minute power", () => {
  it('is the best of the four weeks up to now, rising or falling from the first', () => {
    const power = bestPower(
      [ride(37, 228), ride(20, 241), ride(3, 210), ride(5, null)],
      6,
      TODAY
    )

    expect(power).toMatchObject({
      shown: '241 W',
      change: '+13 W since Mon 2 Nov',
    })
    expect(power?.weeks.map((week) => week.value)).toEqual([
      228, 228, 241, 241, 241, 241,
    ])
  })

  it('is absent with no ride measured in the range', () => {
    expect(bestPower([ride(3, null), ride(80, 250)], 6, TODAY)).toBeUndefined()
  })
})
