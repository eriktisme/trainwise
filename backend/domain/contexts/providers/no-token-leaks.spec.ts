import type { ErrorEvent } from '@sentry/cloudflare'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorIdentity, log } from '@/domain/platform/log'
import { scrubEvent } from '@/domain/platform/sentry'
import { FAKE_CLIENT, fakeIntervals } from '@/tests/fake-intervals/app'
import { importHarness } from '@/tests/import'
import { approveAt, inMemory } from '@/tests/intervals'

import { addFakeHevy, FAKE_HEVY_KEY } from '@/tests/fake-intervals/hevy'

import { httpHevy } from './adapters/hevy'
import { httpIntervals } from './adapters/intervals'
import { httpIntervalsAthlete } from './adapters/intervals-athlete'
import { webCryptoSecrets } from './adapters/secrets'
import {
  type ConnectPorts,
  finishConnecting,
  startConnecting,
} from './app/connect'
import { connectHevy } from './app/connect-hevy'
import { disconnect } from './app/disconnect'
import { syncThresholds } from './app/sync-thresholds'
import { INTERVALS, type StoredConnection } from './domain/connection'
import { PAGE_SIZE } from './domain/import'

const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const REDIRECT = 'https://api.example/providers/intervals/return'

// What Sentry's SDK makes of a thrown error, before scrubEvent: its message, its causes and every log line.
const eventOf = (error: Error, lines: readonly string[]): ErrorEvent => ({
  type: undefined,
  message: error.message,
  exception: {
    values: [error.cause, error]
      .filter((each): each is Error => each instanceof Error)
      .map((each) => ({ type: each.name, value: each.message })),
  },
  extra: { error: Object.fromEntries(Object.entries(error)) },
  breadcrumbs: lines.map((message) => ({ category: 'console', message })),
})

let lines: string[]

beforeEach(() => {
  lines = []
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
    lines.push(String(line))
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('an Intervals.icu access token', () => {
  it('never reaches a log line or a Sentry event, even when saving it or revoking it fails', async () => {
    const intervals = fakeIntervals()
    const reachIntervals = inMemory(intervals)
    let fetcher = reachIntervals
    let saved: StoredConnection | undefined
    const failingSave = (connection: StoredConnection) => {
      saved = connection
      // A failed insert carries its SQL and every parameter, as drizzle's does.
      return Promise.reject(
        new DrizzleQueryError(
          'insert into "providers"."connections" values ($1, $2)',
          [ATHLETE, connection.sealedAccessToken],
          new Error('connection terminated')
        )
      )
    }
    const ports = async (): Promise<ConnectPorts> => ({
      athleteId: ATHLETE,
      connections: {
        find: async () => saved,
        save: failingSave,
        take: async () => saved,
        markLost: async () => {},
      },
      intervals: httpIntervals(
        { url: 'https://intervals.example', ...FAKE_CLIENT },
        (input, init) => fetcher(input, init)
      ),
      secrets: await webCryptoSecrets('cd'.repeat(32)),
      now: () => new Date(),
    })
    const report = (error: unknown) => {
      log({
        service: 'api',
        event: 'request failed',
        reason: errorIdentity(error),
      })
      return scrubEvent(eventOf(error as Error, lines), error)
    }

    const back = await approveAt(
      await startConnecting(await ports(), REDIRECT),
      reachIntervals
    )
    const failedSave = await finishConnecting(await ports(), {
      code: back.searchParams.get('code') ?? '',
      state: back.searchParams.get('state') ?? '',
      redirectUri: REDIRECT,
    }).then(() => undefined, report)
    fetcher = () => Promise.reject(new TypeError('fetch failed'))
    const disconnecting = await ports()
    await disconnect({
      take: async () => ({
        athleteId: ATHLETE,
        connection: await disconnecting.connections.take(INTERVALS),
      }),
      intervals: disconnecting.intervals,
      secrets: disconnecting.secrets,
    })

    const { issued } = (await (
      await reachIntervals('https://intervals.example/_fake/tokens')
    ).json()) as { issued: string[] }
    const [token] = issued
    expect(token).toBeDefined()
    expect(failedSave).toBeDefined()
    const everything = JSON.stringify({ lines, failedSave })
    expect(everything).not.toContain(token)
    expect(everything).not.toContain(saved?.sealedAccessToken)
  })
})

describe('a Hevy API key', () => {
  it('never reaches a log line or a Sentry event, even when saving it fails', async () => {
    const hevy = new Hono()
    addFakeHevy(hevy)
    let sealed = ''
    const failed = await connectHevy(
      {
        athleteId: ATHLETE,
        hevy: httpHevy('https://hevy.example', inMemory(hevy)),
        secrets: await webCryptoSecrets('cd'.repeat(32)),
        save: (connection) => {
          sealed = connection.sealedAccessToken
          return Promise.reject(
            new DrizzleQueryError(
              'insert into "providers"."connections" values ($1, $2)',
              [ATHLETE, sealed],
              new Error('connection terminated')
            )
          )
        },
        now: () => new Date(),
      },
      FAKE_HEVY_KEY
    ).then(
      () => undefined,
      (error: unknown) => {
        log({
          service: 'api',
          event: 'request failed',
          reason: errorIdentity(error),
        })
        return scrubEvent(eventOf(error as Error, lines), error)
      }
    )

    expect(failed).toBeDefined()
    const everything = JSON.stringify({ lines, failed })
    expect(everything).not.toContain(FAKE_HEVY_KEY)
    expect(everything).not.toContain(sealed)
  })
})

describe('the Import', () => {
  it('never puts the token in a step a Workflow keeps, a log line or a Sentry event, even when a page fails', async () => {
    const backingOff = await importHarness()
    await backingOff.fake('/_fake/history', { count: PAGE_SIZE + 1 })
    await backingOff.fake('/_fake/activities/fail', { status: 429, times: 1 })
    const failing = await importHarness({ retries: 1 })
    failing.failing.record = (activities) =>
      new DrizzleQueryError(
        'insert into "training"."activities" values ($1, $2)',
        [ATHLETE, JSON.stringify(activities)],
        new Error('connection terminated')
      )
    const report = (error: unknown) => {
      log({
        service: 'jobs',
        event: 'import failed',
        reason: errorIdentity(error),
      })
      return scrubEvent(eventOf(error as Error, lines), error)
    }

    const ended = await backingOff.run()
    const failed = await failing.run().then(() => undefined, report)

    const kept = JSON.stringify(
      [backingOff, failing].flatMap((each) => [...each.workflow.done.values()])
    )
    const everything = JSON.stringify({ lines, failed, kept })
    expect(ended).toBe('done')
    expect(failed).toBeDefined()
    expect(kept).toContain('rate limited')
    for (const each of [backingOff, failing]) {
      expect(everything).not.toContain(each.token)
      expect(everything).not.toContain(each.held.connection?.sealedAccessToken)
    }
  })
})

describe('a Sync of Thresholds', () => {
  it('never puts the token in a log line or a Sentry event, whether Intervals.icu answers oddly or saving fails', async () => {
    const intervals = fakeIntervals()
    const reachIntervals = inMemory(intervals)
    const secrets = await webCryptoSecrets('cd'.repeat(32))
    let saved: StoredConnection | undefined
    const connectPorts: ConnectPorts = {
      athleteId: ATHLETE,
      connections: {
        find: async () => saved,
        save: async (connection) => {
          saved = connection
        },
        take: async () => saved,
        markLost: async () => {},
      },
      intervals: httpIntervals(
        { url: 'https://intervals.example', ...FAKE_CLIENT },
        reachIntervals
      ),
      secrets,
      now: () => new Date(),
    }
    const back = await approveAt(
      await startConnecting(connectPorts, REDIRECT),
      reachIntervals
    )
    await finishConnecting(connectPorts, {
      code: back.searchParams.get('code') ?? '',
      state: back.searchParams.get('state') ?? '',
      redirectUri: REDIRECT,
    })
    const syncWith = (
      fetcher: typeof fetch,
      mirror: () => Promise<void> = async () => {}
    ) =>
      syncThresholds({
        athleteId: ATHLETE,
        connections: { find: async () => saved, markLost: async () => {} },
        account: httpIntervalsAthlete('https://intervals.example', fetcher),
        secrets,
        mirror,
        budget: { reserve: async () => Date.now(), pauseUntil: async () => {} },
        now: Date.now,
        sleep: async () => {},
      }).then(
        (syncing) => {
          log({ service: 'jobs', event: `thresholds ${syncing.outcome}` })
          return undefined
        },
        (error: unknown) => {
          log({
            service: 'jobs',
            event: 'message failed',
            reason: errorIdentity(error),
          })
          return scrubEvent(eventOf(error as Error, lines), error)
        }
      )

    const oddAnswer = await syncWith(async () =>
      Response.json({ sportSettings: 'not a list' })
    )
    const failedMirror = await syncWith(reachIntervals, () =>
      Promise.reject(
        new DrizzleQueryError(
          'update "athletes"."sport_thresholds" set "threshold_power" = $1',
          [248],
          new Error('connection terminated')
        )
      )
    )

    const { issued } = (await (
      await reachIntervals('https://intervals.example/_fake/tokens')
    ).json()) as { issued: string[] }
    const [token] = issued
    expect(token).toBeDefined()
    expect(oddAnswer).toBeDefined()
    expect(failedMirror).toBeDefined()
    const everything = JSON.stringify({ lines, oddAnswer, failedMirror })
    expect(everything).not.toContain(token)
    expect(everything).not.toContain(saved?.sealedAccessToken)
  })
})
