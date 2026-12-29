import type { Athlete, Entitlement } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ApiResult } from '@/api/client'
import { coalesced } from '@/update/follow'

import { hasSubscription, replaceEntitlement } from './entitlement'
import { ACCESS_WAIT_MS, askUntil, refreshWith } from './refresh'

const phone = () => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-04-06T10:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

const trial: Entitlement = {
  active: true,
  endsAt: '2027-04-20T10:00:00Z',
  kind: 'trial',
  store: 'app store',
  renews: true,
  hadTrial: true,
}

const answer = (entitlement: Entitlement): ApiResult<Athlete> => ({
  ok: true,
  data: { id: '0193a1b2-0000-7000-8000-000000000001', entitlement } as Athlete,
})

const busy = (status: number, retryAfterSeconds: number) =>
  ({ ok: false, reason: 'failed', status, retryAfterSeconds }) as const

const waitFor = async (answers: ApiResult<Athlete>[]) => {
  const db = phone()
  const started = Date.now()
  let asked = 0
  let tookMs = 0
  const arrived = () => hasSubscription(db, new Date())
  const waiting = askUntil(arrived, () =>
    refreshWith(
      db,
      async () => answers[Math.min(asked++, answers.length - 1)]!,
      () => undefined
    )
  ).then(() => {
    tookMs = Date.now() - started
  })
  await vi.advanceTimersByTimeAsync(ACCESS_WAIT_MS * 2)
  await waiting
  return { arrived: arrived(), asked, tookMs }
}

describe('waiting for a purchase to reach TrainWise', () => {
  it('ends as soon as TrainWise finds it at RevenueCat', async () => {
    const none = answer({ ...trial, active: false, kind: null })
    const waited = await waitFor([none, answer(trial)])
    expect(waited).toMatchObject({ arrived: true, asked: 2 })
    expect(waited.tookMs).toBeLessThan(ACCESS_WAIT_MS)
  })

  it('is not over with free time TrainWise gave, and gives up in time', async () => {
    const granted = answer({ ...trial, kind: 'granted', store: null })
    const waited = await waitFor([granted])
    expect(waited).toMatchObject({ arrived: false, tookMs: ACCESS_WAIT_MS })
    // The API allows 5 a minute, and Check again needs some of them.
    expect(waited.asked).toBeLessThanOrEqual(3)
  })
})

it.each([429, 503])(
  'does not ask again before the wait a %i names is over, then does',
  async (status) => {
    const db = phone()
    let asked = 0
    const refresh = (result: ApiResult<Athlete>) =>
      refreshWith(
        db,
        async () => {
          asked += 1
          return result
        },
        () => undefined
      )
    await refresh(busy(status, 60))
    vi.advanceTimersByTime(59_000)
    expect(await refresh(answer(trial))).toBe(false)
    expect(asked).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(await refresh(answer(trial))).toBe(true)
  }
)

it('keeps the access it brought when an Update already on its way lands after it', async () => {
  const db = phone()
  let held: Entitlement = { ...trial, active: false, kind: null }
  const update = coalesced(async () => {
    const page = held
    await new Promise((resolve) => setTimeout(resolve, 1000))
    db.transaction((tx) => replaceEntitlement(tx, page))
  })
  const onItsWay = update()
  held = trial
  await refreshWith(db, async () => answer(held), update)
  await vi.advanceTimersByTimeAsync(5000)
  await onItsWay
  expect(hasSubscription(db, new Date())).toBe(true)
})
