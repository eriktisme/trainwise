import { beforeEach, describe, expect, it } from 'vitest'

import type { Thresholds } from '@/domain/contexts/athletes'
import {
  FAKE_ATHLETE,
  FAKE_CLIENT,
  fakeIntervals,
} from '@/tests/fake-intervals/app'
import { approveAt, inMemory } from '@/tests/intervals'

import { httpIntervals } from '../adapters/intervals'
import { httpIntervalsAthlete } from '../adapters/intervals-athlete'
import { webCryptoSecrets } from '../adapters/secrets'
import type { StoredConnection } from '../domain/connection'
import { finishConnecting, startConnecting } from './connect'
import { syncThresholds, type SyncThresholdsPorts } from './sync-thresholds'

const KEY = 'ab'.repeat(32)
const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const REDIRECT = 'https://api.example/providers/intervals/return'
const INTERVALS_URL = 'https://intervals.example'

const HELD: Thresholds = {
  restingHeartRate: 50,
  weightKilograms: null,
  sports: [
    {
      sport: 'cycling',
      thresholdPace: null,
      thresholdPower: 230,
      thresholdHeartRate: 160,
      maxHeartRate: 180,
      paceZones: [],
      powerZones: [],
      heartRateZones: [],
      setAt: null,
    },
  ],
}

let fetcher: ReturnType<typeof inMemory>
let connection: StoredConnection | undefined
let profile: Thresholds

// Connects through the fake's own OAuth, so the token is one it knows.
const connected = async () => {
  const intervals = fakeIntervals()
  fetcher = inMemory(intervals)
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
    secrets: await webCryptoSecrets(KEY),
    now: () => new Date(),
  }
  const back = await approveAt(await startConnecting(ports, REDIRECT), fetcher)
  await finishConnecting(ports, {
    code: back.searchParams.get('code') ?? '',
    state: back.searchParams.get('state') ?? '',
    redirectUri: REDIRECT,
  })
}

const portsFor = async (): Promise<SyncThresholdsPorts> => ({
  athleteId: ATHLETE,
  connections: {
    find: async () => connection,
    markLost: async (_provider, _connectedAt, at) => {
      if (connection !== undefined) connection = { ...connection, lostAt: at }
    },
  },
  account: httpIntervalsAthlete(INTERVALS_URL, (input, init) =>
    fetcher(input, init)
  ),
  secrets: await webCryptoSecrets(KEY),
  mirror: async (thresholds) => {
    profile = thresholds
  },
  budget: { reserve: async () => Date.now(), pauseUntil: async () => {} },
  now: Date.now,
  sleep: async () => {},
})

const tokenAt = async () =>
  (
    (await (await fetcher(`${INTERVALS_URL}/_fake/tokens`)).json()) as {
      issued: string[]
    }
  ).issued[0]

beforeEach(async () => {
  connection = undefined
  profile = HELD
  await connected()
})

describe('a Sync of Thresholds', () => {
  it('copies what Intervals.icu holds for running and cycling, and nothing for other sports', async () => {
    const syncing = await syncThresholds(await portsFor())

    expect(syncing.outcome).toBe('mirrored')
    expect(profile.sports.map((sport) => sport.sport)).toEqual([
      'running',
      'cycling',
    ])
  })

  it('changes nothing when Intervals.icu does not answer', async () => {
    fetcher = () => Promise.reject(new TypeError('fetch failed'))

    const syncing = await syncThresholds(await portsFor())

    expect(syncing.outcome).toBe('unavailable')
    expect(profile).toBe(HELD)
  })

  it('says how long Intervals.icu asked to wait when it is rate limiting', async () => {
    fetcher = async () =>
      new Response(null, { status: 429, headers: { 'Retry-After': '120' } })

    const syncing = await syncThresholds(await portsFor())

    expect(syncing).toEqual({ outcome: 'unavailable', retryAfterSeconds: 120 })
    expect(profile).toBe(HELD)
  })

  it('asks Intervals.icu nothing while the request budget is far off, leaving the wait to the queue', async () => {
    let asked = 0
    const counting = fetcher
    fetcher = (input, init) => {
      asked += 1
      return counting(input, init)
    }
    const ports = await portsFor()

    const syncing = await syncThresholds({
      ...ports,
      budget: {
        reserve: async () => Date.now() + 90_000,
        pauseUntil: async () => {},
      },
    })

    expect(syncing).toEqual({ outcome: 'unavailable', retryAfterSeconds: 90 })
    expect(asked).toBe(0)
  })

  it('holds every other request back as long as a rate limit asks', async () => {
    fetcher = async () =>
      new Response(null, { status: 429, headers: { 'Retry-After': '120' } })
    const paused: number[] = []
    const ports = await portsFor()

    await syncThresholds({
      ...ports,
      now: () => 1_000_000,
      budget: {
        reserve: async () => 1_000_000,
        pauseUntil: async (at) => {
          paused.push(at)
        },
      },
    })

    expect(paused).toEqual([1_120_000])
  })

  it('changes nothing once the Athlete has revoked TrainWise at Intervals.icu', async () => {
    await fetcher(`${INTERVALS_URL}/api/v1/disconnect-app`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await tokenAt()}` },
    })

    const syncing = await syncThresholds(await portsFor())
    const after = await syncThresholds(await portsFor())

    expect(syncing.outcome).toBe('refused')
    expect(after.outcome).toBe('lost')
    expect(profile).toBe(HELD)
  })

  it('changes nothing for an Athlete who has disconnected', async () => {
    connection = undefined

    const syncing = await syncThresholds(await portsFor())

    expect(syncing.outcome).toBe('not connected')
    expect(profile).toBe(HELD)
  })

  it('follows a change the Athlete makes at Intervals.icu', async () => {
    await fetcher(
      `${INTERVALS_URL}/api/v1/athlete/${FAKE_ATHLETE.id}/sport-settings/Ride`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${await tokenAt()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ftp: 263 }),
      }
    )

    await syncThresholds(await portsFor())

    expect(
      profile.sports.find((sport) => sport.sport === 'cycling')?.thresholdPower
    ).toBe(263)
  })
})
