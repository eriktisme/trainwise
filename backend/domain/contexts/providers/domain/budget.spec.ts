import { describe, expect, it } from 'vitest'

import { DAY_MS, decide, QUARTER_HOUR_MS, retryAfterMs } from './budget'

const LIMITS = { perDay: 6, perQuarterHour: 4, perSecond: 2 }
const NOW = 1_800_000_000_000

describe('the request budget', () => {
  it('lets a request through while every window has room', () => {
    expect(decide([NOW - 5000], 0, NOW, LIMITS)).toEqual({ granted: true })
  })

  it('holds a request back until the oldest in a full second has left it', () => {
    expect(decide([NOW - 300, NOW - 100], 0, NOW, LIMITS)).toEqual({
      granted: false,
      waitMs: 700,
    })
  })

  it('holds a request back until a full quarter of an hour has room', () => {
    const sent = [60_000, 50_000, 40_000, 30_000].map((ago) => NOW - ago)

    expect(decide(sent, 0, NOW, LIMITS)).toEqual({
      granted: false,
      waitMs: QUARTER_HOUR_MS - 60_000,
    })
  })

  it('holds a request back until a full day has room', () => {
    const sent = [5, 4, 3, 2].map((hours) => NOW - hours * 3_600_000)
    sent.push(NOW - QUARTER_HOUR_MS - 2000, NOW - QUARTER_HOUR_MS - 1000)

    expect(decide(sent, 0, NOW, LIMITS)).toEqual({
      granted: false,
      waitMs: DAY_MS - 5 * 3_600_000,
    })
  })

  it('holds every request back while Intervals.icu asked to wait', () => {
    expect(decide([], NOW + 7000, NOW, LIMITS)).toEqual({
      granted: false,
      waitMs: 7000,
    })
  })
})

describe('Retry-After', () => {
  it('waits the seconds it names, or until the date it names, or a minute', () => {
    expect(retryAfterMs('7', NOW)).toBe(7000)
    expect(retryAfterMs(new Date(NOW + 30_000).toUTCString(), NOW)).toBe(30_000)
    expect(retryAfterMs(null, NOW)).toBe(60_000)
  })
})
