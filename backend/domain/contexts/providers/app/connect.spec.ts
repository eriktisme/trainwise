import { beforeEach, describe, expect, it } from 'vitest'

import { approveAt, inMemory } from '@/tests/intervals'
import {
  FAKE_ATHLETE,
  FAKE_CLIENT,
  fakeIntervals,
} from '@/tests/fake-intervals/app'

import { httpIntervals } from '../adapters/intervals'
import { webCryptoSecrets } from '../adapters/secrets'
import { APPROVAL_WINDOW_MS } from '../domain/approval'
import {
  INTERVALS,
  type Provider,
  type StoredConnection,
} from '../domain/connection'
import { type ConnectPorts, finishConnecting, startConnecting } from './connect'
import { type DisconnectPorts, disconnect } from './disconnect'
import type { AthletesConnections } from './ports'

const KEY = 'ab'.repeat(32)
const REDIRECT = 'https://api.example/providers/intervals/return'
const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const ANOTHER = '01a24f65-eb1b-7129-9456-831b75cb23c0'

const inMemoryConnections = () => {
  const rows = new Map<Provider, StoredConnection>()
  const port: AthletesConnections = {
    find: async (provider) => rows.get(provider),
    save: async (connection) => {
      rows.set(connection.provider, connection)
    },
    take: async (provider) => {
      const taken = rows.get(provider)
      rows.delete(provider)
      return taken
    },
    markLost: async (provider, connectedAt, at) => {
      const held = rows.get(provider)
      if (held?.connectedAt.getTime() === connectedAt.getTime())
        rows.set(provider, { ...held, lostAt: at })
    },
  }
  return { port, rows }
}

let intervals: ReturnType<typeof fakeIntervals>
let fetcher: ReturnType<typeof inMemory>
let stored: ReturnType<typeof inMemoryConnections>
let clock: Date

const portsFor = async (athleteId = ATHLETE): Promise<ConnectPorts> => ({
  athleteId,
  connections: stored.port,
  intervals: httpIntervals(
    { url: 'https://intervals.example', ...FAKE_CLIENT },
    fetcher
  ),
  secrets: await webCryptoSecrets(KEY),
  now: () => clock,
})

const disconnectPortsFor = async (key = KEY): Promise<DisconnectPorts> => {
  const ports = await portsFor()
  return {
    take: async () => ({
      athleteId: ATHLETE,
      connection: await ports.connections.take(INTERVALS),
    }),
    intervals: ports.intervals,
    secrets: await webCryptoSecrets(key),
  }
}

const tokensAt = async () =>
  (await (await fetcher('https://intervals.example/_fake/tokens')).json()) as {
    issued: string[]
    revoked: string[]
  }

const approved = async (approve = true) => {
  const authorizeUrl = await startConnecting(await portsFor(), REDIRECT)
  const back = await approveAt(authorizeUrl, fetcher, approve)
  return {
    code: back.searchParams.get('code') ?? '',
    state: back.searchParams.get('state') ?? '',
    error: back.searchParams.get('error'),
    redirectUri: REDIRECT,
  }
}

beforeEach(() => {
  intervals = fakeIntervals()
  fetcher = inMemory(intervals)
  stored = inMemoryConnections()
  clock = new Date('2027-01-12T18:00:00Z')
})

describe('connecting Intervals.icu', () => {
  it('stores the token Intervals.icu handed out, sealed, for the Athlete who approved', async () => {
    const connecting = await finishConnecting(
      await portsFor(),
      await approved()
    )

    const [issued] = (await tokensAt()).issued
    const row = stored.rows.get('intervals.icu')
    expect(connecting).toMatchObject({
      outcome: 'connected',
      connection: { providerAthleteId: FAKE_ATHLETE.id, connectedAt: clock },
    })
    expect(row?.sealedAccessToken).not.toContain(issued)
    expect(
      await (
        await webCryptoSecrets(KEY)
      ).openToken(row?.sealedAccessToken ?? '', ATHLETE)
    ).toBe(issued)
  })

  it('asks Intervals.icu to read training and write only the calendar', async () => {
    const authorizeUrl = new URL(
      await startConnecting(await portsFor(), REDIRECT)
    )

    expect(authorizeUrl.searchParams.get('scope')).toBe(
      'ACTIVITY:READ,WELLNESS:READ,SETTINGS:READ,CALENDAR:WRITE'
    )
  })

  it('refuses an approval another Athlete started', async () => {
    const connecting = await finishConnecting(
      await portsFor(ANOTHER),
      await approved()
    )

    expect(connecting).toEqual({ outcome: 'expired' })
    expect(stored.rows.size).toBe(0)
  })

  it('refuses an approval that took longer than its window', async () => {
    const approval = await approved()
    clock = new Date(clock.getTime() + APPROVAL_WINDOW_MS + 1)

    const connecting = await finishConnecting(await portsFor(), approval)

    expect(connecting).toEqual({ outcome: 'expired' })
  })

  it('refuses a state TrainWise did not seal', async () => {
    const approval = await approved()
    // The sealed body's first character, since every bit of it counts, unlike the last one's.
    const [version, iv, body = ''] = approval.state.split('.')
    const tampered = `${body.startsWith('A') ? 'B' : 'A'}${body.slice(1)}`

    const connecting = await finishConnecting(await portsFor(), {
      ...approval,
      state: `${version}.${iv}.${tampered}`,
    })

    expect(connecting).toEqual({ outcome: 'expired' })
  })

  it('answers connected again for a retried request, though Intervals.icu takes each code once', async () => {
    const approval = await approved()
    await finishConnecting(await portsFor(), approval)

    const again = await finishConnecting(await portsFor(), approval)

    expect(again).toMatchObject({ outcome: 'connected' })
    expect((await tokensAt()).issued).toHaveLength(1)
  })

  it('answers refused for a code Intervals.icu does not know', async () => {
    const approval = await approved()

    const connecting = await finishConnecting(await portsFor(), {
      ...approval,
      code: 'made-up',
    })

    expect(connecting).toEqual({ outcome: 'refused' })
  })

  it('answers unavailable, and stores nothing, when Intervals.icu does not answer', async () => {
    const approval = await approved()
    fetcher = () => Promise.reject(new TypeError('fetch failed'))

    const connecting = await finishConnecting(await portsFor(), approval)

    expect(connecting).toEqual({ outcome: 'unavailable' })
    expect(stored.rows.size).toBe(0)
  })
})

describe('disconnecting Intervals.icu', () => {
  it('revokes the token at Intervals.icu and deletes it', async () => {
    await finishConnecting(await portsFor(), await approved())

    const disconnecting = await disconnect(await disconnectPortsFor())

    const { issued, revoked } = await tokensAt()
    expect(disconnecting).toEqual({
      outcome: 'disconnected',
      revocation: 'revoked',
    })
    expect(revoked).toEqual(issued)
    expect(stored.rows.size).toBe(0)
  })

  it('still deletes the token when Intervals.icu does not answer', async () => {
    await finishConnecting(await portsFor(), await approved())
    fetcher = () => Promise.reject(new TypeError('fetch failed'))

    const disconnecting = await disconnect(await disconnectPortsFor())

    expect(disconnecting).toEqual({
      outcome: 'disconnected',
      revocation: 'unavailable',
    })
    expect(stored.rows.size).toBe(0)
  })

  it('still deletes a token it cannot open, such as one sealed under an earlier key', async () => {
    await finishConnecting(await portsFor(), await approved())

    const disconnecting = await disconnect(
      await disconnectPortsFor('cd'.repeat(32))
    )

    expect(disconnecting).toEqual({
      outcome: 'disconnected',
      revocation: 'unopenable',
    })
    expect(stored.rows.size).toBe(0)
  })

  it('answers not connected for an Athlete with no Connection', async () => {
    expect(await disconnect(await disconnectPortsFor())).toEqual({
      outcome: 'not connected',
    })
  })
})
