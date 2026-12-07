import type { ErrorEvent } from '@sentry/cloudflare'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorIdentity, log } from '@/domain/platform/log'
import { scrubEvent } from '@/domain/platform/sentry'
import { FAKE_CLIENT, fakeIntervals } from '@/tests/fake-intervals/app'
import { approveAt, inMemory } from '@/tests/intervals'

import { httpIntervals } from './adapters/intervals'
import { webCryptoSecrets } from './adapters/secrets'
import {
  type ConnectPorts,
  finishConnecting,
  startConnecting,
} from './app/connect'
import { disconnect } from './app/disconnect'
import { INTERVALS, type StoredConnection } from './domain/connection'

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
