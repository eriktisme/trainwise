import { describe, expect, it } from 'vitest'

import { importHarness } from '@/tests/import'

import { PAGE_SIZE } from '../domain/import'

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
    expect((await harness.pagesAsked()).map((page) => page.status)).toEqual([
      429, 200,
    ])
  })

  it('waits for the budget before asking Intervals.icu, rather than asking anyway', async () => {
    const harness = await importHarness()
    harness.permits.push({ granted: false, waitMs: 1200 })

    const end = await harness.run()

    expect(end).toBe('done')
    expect(harness.workflow.sleeps).toEqual([1200])
    expect(await harness.pagesAsked()).toHaveLength(1)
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
})
