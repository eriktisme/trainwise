import { describe, expect, it } from 'vitest'

import { heartRateDriftOf, paceByHeartRateOf } from './measures'

// A second a sample, from the start.
const run = (
  parts: readonly [seconds: number, bpm: number, speed: number][]
) => {
  const heartrate: number[] = []
  const velocity: number[] = []
  for (const [seconds, bpm, speed] of parts)
    for (let second = 0; second < seconds; second += 1) {
      heartrate.push(bpm)
      velocity.push(speed)
    }
  return { heartrate, velocity_smooth: velocity }
}

describe('pace at each heart rate', () => {
  it('counts only running after the warm-up, in bands held for at least 2 minutes', () => {
    const paces = paceByHeartRateOf(
      run([
        // The warm-up: fast for its heart rate while the heart catches up.
        [600, 131, 3.4],
        [300, 149, 3.0],
        [300, 151, 3.2],
        // Too short to call a pace.
        [60, 163, 3.6],
        // Walking, which says nothing about running.
        [300, 150, 1.2],
      ])
    )

    expect(paces).toEqual([{ bpm: 150, seconds: 600, metersPerSecond: 3.1 }])
  })

  it('is none for a run recorded without heart rate', () => {
    expect(paceByHeartRateOf({ velocity_smooth: [3, 3, 3] })).toBeNull()
  })
})

describe('heart-rate drift', () => {
  it('is how far pace per beat fell over the second half of a run held at one pace, after the warm-up', () => {
    const steady = run([
      [600, 120, 3.0],
      [1800, 150, 3.0],
      [1800, 150, 3.0],
    ])
    const drifting = run([
      [600, 120, 3.0],
      [1800, 150, 3.0],
      [1800, 160, 3.0],
    ])

    expect(heartRateDriftOf(steady, 'running')).toBe(0)
    expect(heartRateDriftOf(drifting, 'running')).toBe(0.063)
  })

  it('reads a ride by its power, and is none for a session too short to have two halves of 20 minutes', () => {
    const ride = (seconds: number) => ({
      ...run([
        [600, 120, 0],
        [seconds, 140, 0],
        [seconds, 147, 0],
      ]),
      watts: Array.from({ length: 600 + 2 * seconds }, () => 200),
    })

    expect(heartRateDriftOf(ride(1800), 'cycling')).toBe(0.048)
    expect(heartRateDriftOf(ride(900), 'cycling')).toBeNull()
  })
})
