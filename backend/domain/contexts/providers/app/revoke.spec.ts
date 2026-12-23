import { describe, expect, it } from 'vitest'

import { FAKE_CLIENT, fakeIntervals } from '@/tests/fake-intervals/app'
import { approveAt, inMemory } from '@/tests/intervals'

import { httpIntervals, httpRevoke } from '../adapters/intervals'
import { webCryptoSecrets } from '../adapters/secrets'
import type { StoredConnection } from '../domain/connection'
import { finishConnecting, startConnecting } from './connect'
import { revokeBeforeErasure, type RevokePorts } from './revoke'

const KEY = 'ab'.repeat(32)
const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const REDIRECT = 'https://api.example/providers/intervals/return'
const INTERVALS_URL = 'https://intervals.example'
const NOW = 1_800_000_000_000

// Connects through the fake's own OAuth, so the token is one it knows and can revoke.
const connected = async () => {
  const intervals = fakeIntervals()
  const fetcher = inMemory(intervals)
  let connection: StoredConnection | undefined
  const secrets = await webCryptoSecrets(KEY)
  const ports = {
    athleteId: ATHLETE,
    connections: {
      find: async () => connection,
      save: async (saved: StoredConnection) => {
        connection = saved
      },
      take: async () => connection,
      markLost: async () => {},
    },
    intervals: httpIntervals({ url: INTERVALS_URL, ...FAKE_CLIENT }, fetcher),
    secrets,
    now: () => new Date(),
  }
  const back = await approveAt(await startConnecting(ports, REDIRECT), (url) =>
    fetcher(url, { redirect: 'manual' })
  )
  await finishConnecting(ports, {
    code: back.searchParams.get('code') ?? '',
    state: back.searchParams.get('state') ?? '',
    redirectUri: REDIRECT,
  })
  const sent: string[] = []
  const revoking: RevokePorts = {
    athleteId: ATHLETE,
    connections: { find: async () => connection },
    intervals: {
      revoke: (token) => {
        sent.push(token)
        return httpRevoke(INTERVALS_URL, fetcher)(token)
      },
    },
    secrets,
    alone: (_, revoke) => revoke(),
    budget: { reserve: async () => NOW, pauseUntil: async () => {} },
    now: () => NOW,
    sleep: async () => {},
  }
  const tokens = async () =>
    (await (await fetcher(`${INTERVALS_URL}/_fake/tokens`)).json()) as {
      issued: string[]
      revoked: string[]
    }
  const failRevocations = (status: number) =>
    fetcher(`${INTERVALS_URL}/_fake/revocations/fail`, {
      method: 'POST',
      body: JSON.stringify({ status, times: 1 }),
    })
  return { revoking, sent, tokens, failRevocations }
}

describe('revoking before erasure', () => {
  it('revokes the token at Intervals.icu', async () => {
    const { revoking, tokens } = await connected()

    const revoked = await revokeBeforeErasure(revoking)

    const { issued, revoked: atIntervals } = await tokens()
    expect(revoked).toEqual({ outcome: 'revoked' })
    expect(atIntervals).toEqual(issued)
  })

  it('goes on when Intervals.icu already refuses the token, as on a retry', async () => {
    const { revoking } = await connected()
    await revokeBeforeErasure(revoking)

    expect(await revokeBeforeErasure(revoking)).toEqual({ outcome: 'revoked' })
  })

  it('goes on without asking Intervals.icu when the token does not open', async () => {
    const { revoking, sent } = await connected()
    const otherKey = await webCryptoSecrets('cd'.repeat(32))

    const revoked = await revokeBeforeErasure({
      ...revoking,
      secrets: otherKey,
    })

    expect(revoked).toEqual({ outcome: 'unopenable' })
    expect(sent).toEqual([])
  })

  it.each([400, 403, 404, 408, 503])(
    'leaves the token to revoke later when Intervals.icu answers %i',
    async (status) => {
      const { revoking, tokens, failRevocations } = await connected()
      await failRevocations(status)

      const revoked = await revokeBeforeErasure(revoking)

      expect(revoked).toEqual({ outcome: 'later' })
      expect((await tokens()).revoked).toEqual([])
    }
  )

  it('stops without sending while the request budget is spent for longer than the Athlete should wait', async () => {
    const { revoking, sent } = await connected()

    const revoked = await revokeBeforeErasure({
      ...revoking,
      budget: { reserve: async () => NOW + 30_000, pauseUntil: async () => {} },
    })

    expect(revoked).toEqual({ outcome: 'later' })
    expect(sent).toEqual([])
  })
})
