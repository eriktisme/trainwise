import { beforeEach, describe, expect, it } from 'vitest'

import type {
  MeasuredActivity,
  ProviderActivity,
} from '@/domain/contexts/training'
import { fakeHistory } from '@/tests/fake-intervals/activities'
import { FAKE_CLIENT, fakeIntervals } from '@/tests/fake-intervals/app'
import { approveAt, inMemory } from '@/tests/intervals'

import { httpIntervals } from '../adapters/intervals'
import {
  httpIntervalsActivities,
  httpIntervalsMeasures,
} from '../adapters/intervals-activities'
import { httpIntervalsAthlete } from '../adapters/intervals-athlete'
import { webCryptoSecrets } from '../adapters/secrets'
import type { StoredConnection } from '../domain/connection'
import { activityFromIntervals } from '../domain/import'
import {
  MEASURED_AT_ONCE,
  measureActivities,
  STREAMS_AT_ONCE,
} from './measure-activities'
import { finishConnecting, startConnecting } from './connect'
import {
  catchUpActivities,
  type SyncActivitiesPorts,
  syncActivity,
} from './sync-activities'

const KEY = 'ab'.repeat(32)
const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const REDIRECT = 'https://api.example/providers/intervals/return'
const INTERVALS_URL = 'https://intervals.example'

let fetcher: ReturnType<typeof inMemory>
let connection: StoredConnection | undefined
let stored: Map<string, ProviderActivity>
let asked: number

const connected = async () => {
  fetcher = inMemory(fakeIntervals())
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

const portsFor = async (): Promise<SyncActivitiesPorts> => ({
  athleteId: ATHLETE,
  connections: {
    find: async () => connection,
    markLost: async (_provider, connectedAt, at) => {
      if (connection?.connectedAt.getTime() === connectedAt.getTime())
        connection = { ...connection, lostAt: at }
    },
  },
  intervals: httpIntervalsActivities(INTERVALS_URL, (input, init) => {
    asked += 1
    return fetcher(input, init)
  }),
  secrets: await webCryptoSecrets(KEY),
  account: httpIntervalsAthlete(INTERVALS_URL, (input, init) => {
    asked += 1
    return fetcher(input, init)
  }),
  position: async () => 0,
  write: async (_connectedAt, { store, remove }) => {
    for (const activity of store)
      stored.set(activity.providerActivityId, activity)
    for (const id of remove) stored.delete(id)
  },
  budget: { reserve: async () => Date.now(), pauseUntil: async () => {} },
  now: Date.now,
  sleep: async () => {},
})

const fake = (path: string, body: unknown = {}) =>
  fetcher(`${INTERVALS_URL}${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })

const revoke = async () => {
  const { issued } = (await (
    await fetcher(`${INTERVALS_URL}/_fake/tokens`)
  ).json()) as { issued: string[] }
  await fetcher(`${INTERVALS_URL}/api/v1/disconnect-app`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${issued[0]}` },
  })
}

beforeEach(async () => {
  connection = undefined
  stored = new Map()
  asked = 0
  await connected()
})

describe('a Sync of one Activity', () => {
  it('stores an Activity the watch just uploaded, as Intervals.icu holds it', async () => {
    await fake('/_fake/activities/upload', { id: 'i777', name: 'Tempo run' })

    const syncing = await syncActivity(await portsFor(), 'i777')

    expect(syncing.outcome).toBe('synced')
    expect(stored.get('i777')).toMatchObject({
      sport: 'running',
      name: 'Tempo run',
    })
  })

  it('follows a rename, a corrected type and a recalculated load', async () => {
    await fake('/_fake/activities/upload', { id: 'i777' })
    await syncActivity(await portsFor(), 'i777')
    await fake('/_fake/activities/i777/change', {
      name: 'Hill reps',
      type: 'Ride',
      icu_training_load: 80,
    })

    await syncActivity(await portsFor(), 'i777')

    expect(stored.get('i777')).toMatchObject({
      sport: 'cycling',
      name: 'Hill reps',
      trainingLoad: 80,
    })
  })

  it('removes an Activity deleted at Intervals.icu', async () => {
    await fake('/_fake/activities/upload', { id: 'i777' })
    await syncActivity(await portsFor(), 'i777')
    await fake('/_fake/activities/i777/delete')

    await syncActivity(await portsFor(), 'i777')

    expect(stored.has('i777')).toBe(false)
  })

  it('removes an Activity whose type changed to one TrainWise has no Sport for', async () => {
    await fake('/_fake/activities/upload', { id: 'i777' })
    await syncActivity(await portsFor(), 'i777')
    await fake('/_fake/activities/i777/change', { type: 'Swim' })

    await syncActivity(await portsFor(), 'i777')

    expect(stored.has('i777')).toBe(false)
  })

  it('marks the Connection lost once Intervals.icu refuses the token, and calls it no more', async () => {
    await fake('/_fake/activities/upload', { id: 'i777' })
    await revoke()

    const refused = await syncActivity(await portsFor(), 'i777')
    const askedWhenRefused = asked
    const after = await syncActivity(await portsFor(), 'i777')

    expect(refused.outcome).toBe('refused')
    expect(connection?.lostAt).toBeInstanceOf(Date)
    expect(after.outcome).toBe('lost')
    expect(asked).toBe(askedWhenRefused)
    expect(stored.size).toBe(0)
  })

  it('keeps the Connection when one Activity is refused but the account still reads, and tries again later', async () => {
    await fake('/_fake/activities/upload', { id: 'i777' })
    await fake('/_fake/activities/fail', { status: 401, times: 1 })

    const syncing = await syncActivity(await portsFor(), 'i777')

    expect(syncing.outcome).toBe('unavailable')
    expect(connection?.lostAt).toBeNull()
    expect(asked).toBe(2)
  })

  it("skips an Activity Intervals.icu says is not the Athlete's to read, and keeps the Connection", async () => {
    await fake('/_fake/activities/upload', { id: 'i777' })
    await syncActivity(await portsFor(), 'i777')
    await fake('/_fake/activities/fail', { status: 403, times: 1 })

    const syncing = await syncActivity(await portsFor(), 'i777')

    expect(syncing.outcome).toBe('forbidden')
    expect(connection?.lostAt).toBeNull()
    expect(stored.has('i777')).toBe(true)
  })

  it('waits as Intervals.icu asks when it is rate limiting, storing nothing', async () => {
    await fake('/_fake/activities/fail', {
      status: 429,
      times: 1,
      retryAfter: '90',
    })

    const syncing = await syncActivity(await portsFor(), 'i900000')

    expect(syncing).toEqual({ outcome: 'unavailable', retryAfterSeconds: 90 })
    expect(stored.size).toBe(0)
  })
})

describe('the nightly catch-up', () => {
  it('stores the recent Activities a webhook missed, and none from long ago', async () => {
    await fake('/_fake/history', { count: 60 })

    const syncing = await catchUpActivities(await portsFor())

    // Two a day, the newest a few hours before today, so 15 days hold 30, less the Yoga the fake lists as mobility.
    expect(syncing.outcome).toBe('synced')
    expect(stored.size).toBeGreaterThan(20)
    expect(stored.size).toBeLessThan(40)
    expect(stored.has(`i${900000 - 59}`)).toBe(false)
  })

  it('removes a stored Activity whose type changed to one TrainWise has no Sport for, as a webhook would', async () => {
    await fake('/_fake/activities/upload', { id: 'i777' })
    await syncActivity(await portsFor(), 'i777')
    await fake('/_fake/activities/i777/change', { type: 'Swim' })

    await catchUpActivities(await portsFor())

    expect(stored.has('i777')).toBe(false)
  })

  it('asks Intervals.icu nothing for a lost Connection', async () => {
    if (connection !== undefined)
      connection = { ...connection, lostAt: new Date() }

    const syncing = await catchUpActivities(await portsFor())

    expect(syncing.outcome).toBe('lost')
    expect(asked).toBe(0)
  })
})

describe('measuring Activities', () => {
  it('measures the newest waiting with one list, one set of power curves and a run at a time, and says more wait', async () => {
    const waiting = fakeHistory(400).flatMap((listed) => {
      const activity = activityFromIntervals(listed)
      return activity === undefined
        ? []
        : [{ ...activity, day: activity.startedOn ?? '' }]
    })
    const paths: string[] = []
    const measured: MeasuredActivity[] = []
    const counted: typeof fetch = (input, init) => {
      paths.push(new URL(input instanceof Request ? input.url : input).pathname)
      return fetcher(input, init)
    }

    const measuring = await measureActivities({
      ...(await portsFor()),
      intervals: {
        ...httpIntervalsActivities(INTERVALS_URL, counted),
        ...httpIntervalsMeasures(INTERVALS_URL, counted),
      },
      toMeasure: async (limit) => waiting.slice(0, limit),
      write: async (_connectedAt, found) => {
        measured.push(...found)
      },
    })

    expect(measuring).toEqual({ outcome: 'measured', more: true })
    expect(paths.filter((path) => path.endsWith('/activities'))).toHaveLength(1)
    expect(
      paths.filter((path) => path.endsWith('power-curves.json'))
    ).toHaveLength(1)
    expect(paths.filter((path) => path.endsWith('/streams.json'))).toHaveLength(
      STREAMS_AT_ONCE
    )
    expect(measured.length).toBeLessThanOrEqual(MEASURED_AT_ONCE)
    const of = (sport: string, measure: (each: MeasuredActivity) => unknown) =>
      measured
        .filter(
          (each) =>
            waiting.find(
              (one) => one.providerActivityId === each.providerActivityId
            )?.sport === sport
        )
        .map(measure)
    expect(of('cycling', (each) => each.best20MinutePower)).toContainEqual(
      expect.any(Number)
    )
    // Runs with a heart rate get a pace at each, and one without gets none.
    expect(of('running', (each) => each.paceByHeartRate === null)).toEqual(
      expect.arrayContaining([true, false])
    )
    expect(of('running', (each) => each.elevationGainMeters)).toContainEqual(
      expect.any(Number)
    )
  })
})
