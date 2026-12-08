import { describe, expect, it } from 'vitest'

import {
  type BudgetState,
  DAY_MS,
  EMPTY_BUDGET,
  pause,
  QUARTER_HOUR_MS,
  type RequestLimits,
  reserve,
  reserveWithin,
  retryAfterMs,
  SECOND_MS,
} from './budget'

const LIMITS = { perDay: 12, perQuarterHour: 6, perSecond: 2 }
const NOW = 1_800_000_000_000

const reserveMany = (
  count: number,
  nowOf: (index: number) => number,
  limits: RequestLimits = LIMITS,
  from: BudgetState = EMPTY_BUDGET
) => {
  let state = from
  const times: number[] = []
  for (let index = 0; index < count; index += 1) {
    const reserved = reserve(state, nowOf(index), limits)
    times.push(reserved.at)
    state = reserved.state
  }
  return { times, state }
}

const mostInAnyWindow = (times: readonly number[], windowMs: number) =>
  Math.max(
    ...times.map(
      (start) =>
        times.filter((at) => at >= start && at < start + windowMs).length
    )
  )

describe('the request budget', () => {
  it('gives takers that ask at the same moment each their own time, so none asks twice', () => {
    const { times } = reserveMany(6, () => NOW)

    expect(new Set(times).size).toBe(6)
    expect(times[0]).toBe(NOW)
    expect(times[1]).toBe(NOW + SECOND_MS / LIMITS.perSecond)
  })

  it('never reserves more than a window allows, however the takers arrive', () => {
    const { times } = reserveMany(40, (index) => NOW + index * 7_000)

    expect(mostInAnyWindow(times, SECOND_MS)).toBeLessThanOrEqual(2)
    expect(mostInAnyWindow(times, QUARTER_HOUR_MS)).toBeLessThanOrEqual(6)
    expect(mostInAnyWindow(times, DAY_MS)).toBeLessThanOrEqual(12)
  })

  it('reserves the next time a full quarter of an hour has room', () => {
    const { times } = reserveMany(7, () => NOW)

    expect(times[6]).toBeGreaterThanOrEqual(NOW + QUARTER_HOUR_MS)
    expect(times[6]).toBeLessThanOrEqual(NOW + QUARTER_HOUR_MS + 60_000)
  })

  it('reserves the next time a full day has room', () => {
    const { times } = reserveMany(13, (index) => NOW + index * QUARTER_HOUR_MS)

    expect(times[12]).toBeGreaterThanOrEqual(NOW + DAY_MS)
  })

  it('spends nothing on a taker that will not wait that long, so the next taker keeps its time', () => {
    const { state: full } = reserveMany(6, () => NOW)
    const expected = reserve(full, NOW, LIMITS).at

    const declined = reserveWithin(full, NOW, 5_000, LIMITS)
    const next = reserve(declined.state, NOW, LIMITS)

    expect(declined.at).toBeGreaterThan(NOW + 5_000)
    expect(next.at).toBe(expected)
  })

  it('holds every reservation back while Intervals.icu asked to wait', () => {
    const paused = pause(EMPTY_BUDGET, NOW + 7000)

    expect(reserve(paused, NOW, LIMITS).at).toBe(NOW + 7000)
    expect(pause(paused, NOW + 1000)).toBe(paused)
  })

  it('keeps only a few counts, whatever the day held', () => {
    const { state } = reserveMany(4000, (index) => NOW + index * 20_000, {
      perDay: 4000,
      perQuarterHour: 2000,
      perSecond: 5,
    })

    expect(state.minutes.length).toBeLessThanOrEqual(16)
    expect(state.quarters.length).toBeLessThanOrEqual(97)
  })
})

describe('Retry-After', () => {
  it('waits the seconds it names, or until the date it names, or a minute', () => {
    expect(retryAfterMs('7', NOW)).toBe(7000)
    expect(retryAfterMs(new Date(NOW + 30_000).toUTCString(), NOW)).toBe(30_000)
    expect(retryAfterMs(null, NOW)).toBe(60_000)
  })
})
