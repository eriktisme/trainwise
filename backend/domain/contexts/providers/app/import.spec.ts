import { describe, expect, it } from 'vitest'

import { importable } from '@/tests/fake-intervals/activities'
import { importHarness } from '@/tests/import'

import { SECOND_MS } from '../domain/budget'
import { PAGE_SIZE } from '../domain/import'
import { TooManyTries, TRIES_PER_PAGE } from './import'

const HISTORY = 2 * PAGE_SIZE + 37

describe('the Import', () => {
  it('brings in every Activity, page by page, and says how far it got', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/history', { count: HISTORY })

    const end = await harness.run()

    expect(end).toBe('done')
    expect(harness.stored.size).toBe(HISTORY)
    expect(harness.progress.current).toMatchObject({
      status: 'done',
      activities: HISTORY,
      finishedAt: harness.clock,
    })
    expect(await harness.pagesAsked()).toHaveLength(3)
  })

  it('pages past Strava stubs and a trip to another time zone, keeping every Activity it can', async () => {
    const harness = await importHarness()
    // Strava stubs at a page's edge, and a trip that crosses a page boundary.
    const shape = {
      stravaEvery: 9,
      stravaAt: [PAGE_SIZE - 1, 2 * PAGE_SIZE - 1],
      travel: { from: 100, to: 140 },
    }
    await harness.fake('/_fake/history', { count: HISTORY, ...shape })

    const end = await harness.run()

    expect(end).toBe('done')
    expect(harness.stored.size).toBe(importable(HISTORY, shape))
  })

  it('retries a failed page on its own, without fetching the pages before it again', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/history', { count: HISTORY })
    await harness.fake('/_fake/activities/fail', {
      status: 503,
      times: 1,
      after: 1,
    })

    const end = await harness.run()

    const asked = await harness.pagesAsked()
    expect(end).toBe('done')
    expect(asked.map((page) => page.status)).toEqual([200, 503, 200, 200])
    expect(asked[2]?.newest).toBe(asked[1]?.newest)
    expect(asked.filter((page) => page.newest === null)).toHaveLength(1)
    expect(harness.stored.size).toBe(HISTORY)
  })

  it('says it failed once a page keeps failing, rather than running for ever', async () => {
    const harness = await importHarness({ retries: 2 })
    await harness.fake('/_fake/activities/fail', { status: 500, times: 3 })

    await expect(harness.run()).rejects.toThrow('did not answer')

    expect(harness.progress.current).toMatchObject({ status: 'failed' })
  })

  it('backs off as long as a 429 asks, holding every Import back, then carries on', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/activities/fail', {
      status: 429,
      times: 1,
      retryAfter: '7',
    })

    const end = await harness.run()

    expect(end).toBe('done')
    expect(harness.workflow.sleeps).toEqual([7000])
    expect(harness.pausedUntil).toEqual([harness.clock.getTime() + 7000])
    expect(harness.budget.reserved).toHaveLength(2)
    expect((await harness.pagesAsked()).map((page) => page.status)).toEqual([
      429, 200,
    ])
  })

  it('waits once per page for the time the budget reserved, never asking it again', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/history', { count: HISTORY })
    // Other Imports already hold the next few seconds.
    harness.budget.state = {
      ...harness.budget.state,
      last: harness.clock.getTime() + 3 * SECOND_MS,
    }

    const end = await harness.run()

    expect(end).toBe('done')
    expect(harness.budget.reserved).toHaveLength(3)
    expect(harness.workflow.sleeps).toHaveLength(3)
    expect(new Set(harness.workflow.sleeps).size).toBe(3)
  })

  it('counts a page in once, when the page runs again after it was counted', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/history', { count: HISTORY })
    harness.workflow.lose.add('page 2, try 1')

    const end = await harness.run()

    expect(end).toBe('done')
    expect(harness.progress.current).toMatchObject({ activities: HISTORY })
  })

  it('says it failed once a page is rate limited too often, rather than asking for ever', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/activities/fail', {
      status: 429,
      times: TRIES_PER_PAGE,
      retryAfter: '1',
    })

    await expect(harness.run()).rejects.toThrow(TooManyTries)

    expect(harness.progress.current).toMatchObject({ status: 'failed' })
  })

  it('says it failed when a page is not newest first, rather than skipping Activities', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/history', { count: HISTORY, unordered: true })

    const end = await harness.run()

    expect(end).toBe('failed')
    expect(harness.progress.current).toMatchObject({ status: 'failed' })
  })

  it('stops without using the token once the Athlete has disconnected', async () => {
    const harness = await importHarness()
    harness.held.connection = undefined

    const end = await harness.run()

    expect(end).toBe('stopped')
    expect(await harness.pagesAsked()).toEqual([])
  })

  it('stops without using the token once a newer Connection replaced the one it ran for', async () => {
    const harness = await importHarness()
    const { connection } = harness.held
    if (connection === undefined) throw new Error('Not connected.')
    harness.held.connection = {
      ...connection,
      connectedAt: new Date(connection.connectedAt.getTime() + 60_000),
    }

    const end = await harness.run()

    expect(end).toBe('stopped')
    expect(await harness.pagesAsked()).toEqual([])
  })

  it('marks the Connection lost when Intervals.icu refuses the token, so nothing calls it again', async () => {
    const harness = await importHarness()
    await harness.fake('/_fake/history', { count: 10 })
    await harness.fakeDelete('/api/v1/disconnect-app', harness.token)

    const end = await harness.run()

    expect(end).toBe('failed')
    expect(harness.held.connection?.lostAt).toEqual(harness.clock)
  })

  it('sends nothing for a Connection already lost', async () => {
    const harness = await importHarness()
    const { connection } = harness.held
    if (connection === undefined) throw new Error('Not connected.')
    harness.held.connection = { ...connection, lostAt: harness.clock }

    const end = await harness.run()

    expect(end).toBe('failed')
    expect(await harness.pagesAsked()).toEqual([])
  })
})
