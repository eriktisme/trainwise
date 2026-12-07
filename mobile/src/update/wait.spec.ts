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
    limitMs: 60_000,
    now: () => Date.now(),
  })
  wait.subscribe(() => {})
  return { wait, update }
}

describe('waitUntil', () => {
  it('asks again every few seconds until what it waits for arrives, then stops', () => {
    const arrived = { value: false }
    const { wait, update } = waiting(arrived)

    vi.advanceTimersByTime(9000)
    arrived.value = true
    vi.advanceTimersByTime(60_000)

    expect(update).toHaveBeenCalledTimes(3)
    expect(wait.state()).toBe('waiting')
  })

  it('gives up after a minute, so the screen can say so, and starts over when asked to try again', () => {
    const { wait, update } = waiting({ value: false })

    vi.advanceTimersByTime(60_000)
    expect(wait.state()).toBe('gave up')
    const asked = update.mock.calls.length
    vi.advanceTimersByTime(30_000)
    expect(update).toHaveBeenCalledTimes(asked)

    wait.retry()
    expect(wait.state()).toBe('waiting')
    vi.advanceTimersByTime(3000)
    expect(update).toHaveBeenCalledTimes(asked + 2)
  })
})
