import { describe, expect, it } from 'vitest'

import { paceByHeartRateOf } from './measures'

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
