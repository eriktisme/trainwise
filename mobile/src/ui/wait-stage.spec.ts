import { describe, expect, it } from 'vitest'

import {
  LONGER_AFTER_MS,
  NOT_WAITING,
  SHOW_AFTER_MS,
  SHOWN_FOR_MS,
  type Stage,
  stageOf,
  type WaitTrack,
} from './wait-stage'

// Reads a wait at each moment, in order, as the screen would, and gives the stage at each.
const walk = (moments: readonly (readonly [number, boolean])[]): Stage[] => {
  let track: WaitTrack = NOT_WAITING
  return moments.map(([at, waiting]) => {
    const reading = stageOf(track, waiting, at)
    track = reading.track
    return reading.stage
  })
}

describe('stageOf', () => {
  it('never shows a wait that ends before the first moment passes, so a quick answer does not flash', () => {
    expect(
      walk([
        [0, true],
        [SHOW_AFTER_MS - 50, true],
        [SHOW_AFTER_MS - 10, false],
      ])
    ).toEqual(['hidden', 'hidden', 'hidden'])
  })

  it('keeps a shown wait up for a moment after the answer arrives, so it never blinks', () => {
    const shown = SHOW_AFTER_MS
    expect(
      walk([
        [0, true],
        [shown, true],
        [shown + 50, false],
        [shown + SHOWN_FOR_MS, false],
      ])
    ).toEqual(['hidden', 'shown', 'shown', 'hidden'])
  })

  it('says it is taking longer once the wait runs on, and keeps waiting rather than giving up', () => {
    expect(
      walk([
        [0, true],
        [SHOW_AFTER_MS, true],
        [LONGER_AFTER_MS, true],
        [LONGER_AFTER_MS * 6, true],
      ])
    ).toEqual(['hidden', 'shown', 'taking longer', 'taking longer'])
  })

  it('says when it next changes by itself, so the screen is told without polling', () => {
    expect(stageOf(NOT_WAITING, true, 1000).nextAt).toBe(1000 + SHOW_AFTER_MS)
  })
})
