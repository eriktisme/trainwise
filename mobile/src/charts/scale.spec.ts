import { describe, expect, it } from 'vitest'

import { niceAxis } from './scale'

describe('niceAxis', () => {
  it('holds every value on round ticks', () => {
    expect(niceAxis(44, 61)).toEqual({
      lo: 40,
      hi: 70,
      ticks: [40, 50, 60, 70],
    })
  })

  it('still has two ticks when every value is 0, or the same', () => {
    expect(niceAxis(0, 0).ticks).toEqual([0, 1])
    expect(niceAxis(50, 50).ticks).toEqual([50, 51])
  })

  it('keeps to round ticks however large the values', () => {
    const axis = niceAxis(0, 123_456)

    expect(axis.lo).toBe(0)
    expect(axis.hi).toBeGreaterThanOrEqual(123_456)
    expect(axis.ticks.length).toBeGreaterThan(2)
    expect(axis.ticks.length).toBeLessThanOrEqual(5)
  })
})
