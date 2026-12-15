import { describe, expect, it } from 'vitest'

import { afterFailure, RetryLater, retryDelaySeconds, tryTwice } from './retry'

describe('retryDelaySeconds', () => {
  it("waits as long as Intervals.icu's Retry-After asks", () => {
    expect(retryDelaySeconds(1, 120)).toBe(120)
  })

  it('never retries at once, even when told to', () => {
    expect(retryDelaySeconds(1, 0)).toBe(30)
  })

  it('backs off from a minute, doubling, up to an hour', () => {
    expect(
      [1, 2, 3, 10].map((attempts) => retryDelaySeconds(attempts))
    ).toEqual([60, 120, 240, 3600])
  })

  it('waits for a rate limit, as Intervals.icu asks, for as long as the queue retries', () => {
    expect(
      afterFailure(new RetryLater('IntervalsUnavailable', 90), 15)
    ).toEqual({
      then: 'retry',
      delaySeconds: 90,
    })
  })

  it('sets aside any other failure as dead after a few quick tries, so it alerts the same day', () => {
    const bug = new Error('relation does not exist')
    expect([1, 3, 4].map((attempts) => afterFailure(bug, attempts))).toEqual([
      { then: 'retry', delaySeconds: 1 },
      { then: 'retry', delaySeconds: 1 },
      { then: 'set aside' },
    ])
  })
})

describe('tryTwice', () => {
  it('tries again once the first try fails, as when the hourly run wakes the database', async () => {
    const first = new Error('Failed query: begin')
    const tries = [() => Promise.reject(first), () => Promise.resolve(3)]
    const failures: unknown[] = []
    const relayed = await tryTwice(
      () => tries.shift()!(),
      (error) => failures.push(error)
    )
    expect(relayed).toBe(3)
    expect(failures).toHaveLength(1)
    expect(failures[0]).toBe(first)
  })

  it('fails with the second failure when the database is still out of reach', async () => {
    const second = new Error('still asleep')
    const tries = [
      () => Promise.reject(new Error('Failed query: begin')),
      () => Promise.reject(second),
    ]
    await expect(
      tryTwice(
        () => tries.shift()!(),
        () => {}
      )
    ).rejects.toBe(second)
  })
})
