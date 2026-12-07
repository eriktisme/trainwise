import { describe, expect, it } from 'vitest'

import {
  coalesced,
  FOLLOW_IMPORT_MS,
  FOLLOW_RATE_LIMITED_MS,
  nextFollow,
  QUIET_MS,
} from './follow'

const deferred = () => Promise.withResolvers<void>()

describe('asking for an Update while one runs', () => {
  it('runs one more after it, shared by every ask meanwhile, so nothing changed mid-run is missed', async () => {
    const runs: ReturnType<typeof deferred>[] = []
    const ask = coalesced(async () => {
      const run = deferred()
      runs.push(run)
      await run.promise
      return runs.length
    })

    const first = ask()
    const second = ask()
    const third = ask()
    runs[0]?.resolve()
    await first
    await Promise.resolve()
    runs[1]?.resolve()

    expect(await first).toBe(1)
    expect(await second).toBe(2)
    expect(await third).toBe(2)
    expect(runs).toHaveLength(2)
  })
})

const running = { status: 'running', activities: 500 }
const ok = { ok: true } as const

const afterFailing = (reason: 'rate limited' | 'offline') =>
  nextFollow({
    progress: running,
    outcome: { ok: false, reason },
    seen: undefined,
    now: 0,
  })?.afterMs

describe('following an Import', () => {
  it('looks again every few seconds while it runs', () => {
    expect(
      nextFollow({ progress: running, outcome: ok, seen: undefined, now: 0 })
    ).toEqual({
      afterMs: FOLLOW_IMPORT_MS,
      seen: { activities: 500, since: 0 },
    })
  })

  it('waits longer when the API asks to slow down, and stops while offline', () => {
    expect(afterFailing('rate limited')).toBe(FOLLOW_RATE_LIMITED_MS)
    expect(afterFailing('offline')).toBeUndefined()
  })

  it('stops once the count has not moved for a while, and goes on while it moves', () => {
    const seen = { activities: 500, since: 0 }

    expect(
      nextFollow({ progress: running, outcome: ok, seen, now: QUIET_MS + 1 })
    ).toBeUndefined()
    expect(
      nextFollow({
        progress: { status: 'running', activities: 1000 },
        outcome: ok,
        seen,
        now: QUIET_MS + 1,
      })?.seen
    ).toEqual({ activities: 1000, since: QUIET_MS + 1 })
  })

  it('stops once it is done', () => {
    expect(
      nextFollow({
        progress: { status: 'done', activities: 1037 },
        outcome: ok,
        seen: undefined,
        now: 0,
      })
    ).toBeUndefined()
  })
})
