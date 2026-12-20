import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import { addFakeHevy, FAKE_HEVY_CLIENT } from '@/tests/fake-intervals/hevy'
import { approveAt, inMemory } from '@/tests/intervals'

import { httpHevy, httpHevyAuth } from '../adapters/hevy'
import { webCryptoSecrets } from '../adapters/secrets'
import type { StoredConnection } from '../domain/connection'
import { type AskHevyPorts, hevyKey } from './ask-hevy'
import { finishConnectingHevy, startConnectingHevy } from './connect-hevy'

const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const REDIRECT = 'https://api.example/providers/hevy/callback'

// A connected Athlete whose tokens live in memory, as the database would keep them, against the fake Hevy.
const connected = async (accessSeconds: number) => {
  const hevy = new Hono()
  addFakeHevy(hevy)
  const reach = inMemory(hevy)
  const fake = (path: string, body?: unknown) =>
    reach(`https://hevy.example${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      body: JSON.stringify(body),
    }).then((response) => response.json() as Promise<Record<string, number>>)
  await fake('/_fake/hevy/expires-in', { seconds: accessSeconds })
  const auth = httpHevyAuth(
    { authUrl: 'https://hevy.example/hevy', ...FAKE_HEVY_CLIENT },
    reach
  )
  const secrets = await webCryptoSecrets('cd'.repeat(32))
  let stored: StoredConnection | undefined
  let claimedUntil = 0
  const connecting = {
    athleteId: ATHLETE,
    auth,
    secrets,
    find: async () => stored,
    save: async (connection: StoredConnection) => {
      stored = connection
    },
    now: () => new Date(),
  }
  const back = await approveAt(
    await startConnectingHevy(connecting, REDIRECT),
    reach
  )
  await finishConnectingHevy(connecting, {
    code: back.searchParams.get('code') ?? '',
    state: back.searchParams.get('state') ?? '',
    redirectUri: REDIRECT,
  })
  const ports: AskHevyPorts = {
    athleteId: ATHLETE,
    connections: {
      find: async () => stored,
      markLost: async (_provider, _connectedAt, at) => {
        if (stored !== undefined) stored = { ...stored, lostAt: at }
      },
    },
    tokens: {
      claimRefresh: async (_connectedAt, now, until) => {
        if (claimedUntil > now.getTime()) return false
        claimedUntil = until.getTime()
        return true
      },
      saveRefreshed: async (_connectedAt, tokens) => {
        if (stored !== undefined) stored = { ...stored, ...tokens }
        claimedUntil = 0
      },
      releaseRefresh: async () => {
        claimedUntil = 0
      },
    },
    auth,
    secrets,
    now: Date.now,
  }
  return {
    ports,
    fake,
    hevy: httpHevy('https://hevy.example', reach),
    claim: () => {
      claimedUntil = Date.now() + 60_000
    },
    stored: () => stored,
  }
}

describe("a Hevy Connection's access token", () => {
  it('is renewed once it is about to run out, and the new pair is kept for the next job', async () => {
    const athlete = await connected(60)
    const first = await hevyKey(athlete.ports)
    expect(first.outcome).toBe('opened')
    expect((await athlete.fake('/_fake/hevy/refreshes')).refreshes).toBe(1)
    await athlete.fake('/_fake/hevy/expires-in', { seconds: 3600 })
    const renewed = await hevyKey(athlete.ports)
    expect(renewed.outcome).toBe('opened')
    expect((await athlete.fake('/_fake/hevy/refreshes')).refreshes).toBe(2)
    expect((await hevyKey(athlete.ports)).outcome).toBe('opened')
    expect((await athlete.fake('/_fake/hevy/refreshes')).refreshes).toBe(2)
  })

  it('is left to the job already renewing it, so no single-use refresh token is spent twice', async () => {
    const athlete = await connected(60)
    athlete.claim()
    expect((await hevyKey(athlete.ports)).outcome).toBe('unavailable')
    expect((await athlete.fake('/_fake/hevy/refreshes')).refreshes).toBe(0)
  })

  it('loses the Connection once Hevy will not renew it, such as after the Athlete removed TrainWise there', async () => {
    const athlete = await connected(60)
    await athlete.fake('/_fake/hevy/revoke', {})
    expect((await hevyKey(athlete.ports)).outcome).toBe('lost')
    expect(athlete.stored()?.lostAt).not.toBeNull()
  })

  // Hevy does not say which status a request outside the OAuth app's scopes gets, so both are tried.
  it.each([403, 401])(
    "is kept when Hevy answers %i to a request outside the scopes of TrainWise's app, which fails alone",
    async (status) => {
      const athlete = await connected(3600)
      await athlete.fake('/_fake/hevy/scopes', {
        scopes: ['read-workout', 'modify-routine'],
        status,
      })
      const key = await hevyKey(athlete.ports)
      if (key.outcome !== 'opened') throw new Error(key.outcome)

      expect(
        await key.ask((token) => athlete.hevy.exerciseTemplates(token, 1))
      ).toEqual({ outcome: 'forbidden', status })
      expect(athlete.stored()?.lostAt).toBeNull()
      expect(
        (
          await key.ask((token) =>
            athlete.hevy.workoutEvents(token, '2026-12-01T00:00:00Z', 1)
          )
        ).outcome
      ).toBe('answered')
    }
  )

  it('loses the Connection when Hevy refuses a request and then will not renew the token', async () => {
    const athlete = await connected(3600)
    const key = await hevyKey(athlete.ports)
    if (key.outcome !== 'opened') throw new Error(key.outcome)
    await athlete.fake('/_fake/hevy/revoke', {})

    expect(
      await key.ask((token) => athlete.hevy.exerciseTemplates(token, 1))
    ).toEqual({ outcome: 'lost' })
    expect(athlete.stored()?.lostAt).not.toBeNull()
  })
})
