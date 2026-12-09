import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { waitUntil } from './wait'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

const waiting = (arrived: { value: boolean }) => {
  const update = vi.fn()
  const wait = waitUntil({
    done: () => arrived.value,
    update,
    everyMs: 3000,
    slowAfterMs: 60_000,
    slowEveryMs: 30_000,
    now: () => Date.now(),
  })
  const leave = wait.subscribe(() => {})
  return { update, leave }
}

describe('waitUntil', () => {
  it('asks again every few seconds until what it waits for arrives, then stops', () => {
    const arrived = { value: false }
    const { update } = waiting(arrived)

    vi.advanceTimersByTime(9000)
    arrived.value = true
    vi.advanceTimersByTime(60_000)

    expect(update).toHaveBeenCalledTimes(3)
  })

  it('keeps asking after a minute, less often, so what it waits for still fills in by itself', () => {
    const { update } = waiting({ value: false })

    vi.advanceTimersByTime(60_000)
    const inTheFirstMinute = update.mock.calls.length
    vi.advanceTimersByTime(120_000)

    expect(update.mock.calls.length - inTheFirstMinute).toBeGreaterThan(0)
    expect(update.mock.calls.length - inTheFirstMinute).toBeLessThan(10)
  })

  it('stops asking once the screen closes', () => {
    const { update, leave } = waiting({ value: false })

    leave()
    vi.advanceTimersByTime(60_000)

    expect(update).not.toHaveBeenCalled()
  })
})
