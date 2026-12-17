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

const HOUR_MS = 60 * 60 * 1000
const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR_MS)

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

    const syncing = await catchUpActivities({
      ...(await portsFor()),
      lastActivityWebhookAt: async () => null,
    })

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

    await catchUpActivities({
      ...(await portsFor()),
      lastActivityWebhookAt: async () => null,
    })

    expect(stored.has('i777')).toBe(false)
  })

  describe('counting Activities a webhook should have announced', () => {
    const missedSince = async (
      lastWebhook: Date | null,
      connectedHoursAgo = 48
    ) => {
      if (connection !== undefined)
        connection = { ...connection, connectedAt: hoursAgo(connectedHoursAgo) }
      const syncing = await catchUpActivities({
        ...(await portsFor()),
        lastActivityWebhookAt: async () => lastWebhook,
      })
      return syncing.outcome === 'synced' && 'missed' in syncing.webhooks
        ? syncing.webhooks.missed
        : -1
    }
    const upload = (id: string, created: Date, more: object = {}) =>
      fake('/_fake/activities/upload', {
        id,
        createdAt: created.toISOString(),
        ...more,
      })

    it('counts what Intervals.icu got after the last webhook, hours before the run, but none from Strava', async () => {
      await upload('i801', hoursAgo(20))
      await upload('i802', hoursAgo(5))
      await upload('i806', hoursAgo(5), { name: 'From Strava' })
      await fake('/_fake/activities/i806/change', { source: 'STRAVA' })

      expect(await missedSince(hoursAgo(30))).toBe(2)
    })

    it('counts nothing a webhook came after', async () => {
      await upload('i803', hoursAgo(20))

      expect(await missedSince(hoursAgo(19))).toBe(0)
    })

    it('counts nothing Intervals.icu got moments ago, whose webhook may still be on its way', async () => {
      await upload('i804', hoursAgo(1))

      expect(await missedSince(hoursAgo(30))).toBe(0)
    })

    it('counts nothing from before the Connection, which no webhook was sent for', async () => {
      await upload('i805', hoursAgo(60))

      expect(await missedSince(null)).toBe(0)
    })

    it('counts nothing from before a quiet spell, once the outbox forgot the last webhook', async () => {
      await upload('i807', hoursAgo(14.5 * 24))

      expect(await missedSince(null, 30 * 24)).toBe(0)
    })

    it('still stores an Activity whose created time comes in a shape it does not know', async () => {
      await upload('i809', hoursAgo(5))
      await fake('/_fake/activities/i809/change', { created: 1_700_000_000 })

      expect(await missedSince(hoursAgo(30))).toBe(0)
      expect(stored.has('i809')).toBe(true)
    })

    it('leaves the pass synced when the last webhook cannot be read', async () => {
      await upload('i808', hoursAgo(5))

      const syncing = await catchUpActivities({
        ...(await portsFor()),
        lastActivityWebhookAt: async () => {
          throw new Error('database down')
        },
      })

      expect(syncing).toEqual({
        outcome: 'synced',
        webhooks: { unchecked: 'Error' },
      })
      expect(stored.has('i808')).toBe(true)
    })
  })

  it('asks Intervals.icu nothing for a lost Connection', async () => {
    if (connection !== undefined)
      connection = { ...connection, lostAt: new Date() }

    const syncing = await catchUpActivities({
      ...(await portsFor()),
      lastActivityWebhookAt: async () => null,
    })

    expect(syncing.outcome).toBe('lost')
    expect(asked).toBe(0)
  })
})

describe('measuring Activities', () => {
  const waiting = fakeHistory(400).flatMap((listed) => {
    const activity = activityFromIntervals(listed)
    return activity === undefined
      ? []
      : [{ ...activity, day: activity.startedOn ?? '', onlyZones: false }]
  })
  const backgroundBudget = (roomInMs: number) => ({
    reserve: async () => Date.now(),
    pauseUntil: async () => {},
    roomInMs: async () => roomInMs,
  })

  it('measures the newest waiting with one list, one set of power curves and a run at a time, and says more wait', async () => {
    const paths: string[] = []
    const measured: MeasuredActivity[] = []
    const counted: typeof fetch = (input, init) => {
      paths.push(new URL(input instanceof Request ? input.url : input).pathname)
      return fetcher(input, init)
    }

    const measuring = await measureActivities({
      ...(await portsFor()),
      budget: backgroundBudget(0),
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

  it('asks only the list for Activities measured before time in zones were kept, and keeps what was measured', async () => {
    const paths: string[] = []
    const measured: MeasuredActivity[] = []
    const counted: typeof fetch = (input, init) => {
      paths.push(new URL(input instanceof Request ? input.url : input).pathname)
      return fetcher(input, init)
    }

    await measureActivities({
      ...(await portsFor()),
      budget: backgroundBudget(0),
      intervals: {
        ...httpIntervalsActivities(INTERVALS_URL, counted),
        ...httpIntervalsMeasures(INTERVALS_URL, counted),
      },
      toMeasure: async (limit) =>
        waiting
          .slice(0, limit)
          .map((activity) => ({ ...activity, onlyZones: true })),
      write: async (_connectedAt, found) => {
        measured.push(...found)
      },
    })

    expect(paths).toEqual([expect.stringMatching(/\/activities$/)])
    expect(measured).toHaveLength(MEASURED_AT_ONCE)
    expect(measured.filter((each) => 'paceByHeartRate' in each)).toEqual([])
    expect(measured.map((each) => each.timeInZones?.by)).toEqual(
      expect.arrayContaining(['heart-rate', 'pace', null])
    )
  })

  it('finds an Activity stored without its local day, whose UTC day is the next', async () => {
    const run = waiting.find(
      (each) => each.sport === 'running' && each.averageHeartRate !== null
    )
    const measured: MeasuredActivity[] = []
    const day = new Date(Date.parse(`${run?.startedOn}T00:00:00Z`) + 86_400_000)

    await measureActivities({
      ...(await portsFor()),
      budget: backgroundBudget(0),
      intervals: {
        ...httpIntervalsActivities(INTERVALS_URL, fetcher),
        ...httpIntervalsMeasures(INTERVALS_URL, fetcher),
      },
      toMeasure: async () =>
        run === undefined
          ? []
          : [
              {
                ...run,
                day: day.toISOString().slice(0, 10),
                onlyZones: true,
              },
            ],
      write: async (_connectedAt, found) => {
        measured.push(...found)
      },
    })

    expect(measured.map((each) => each.timeInZones?.by)).toEqual(['heart-rate'])
  })

  it("asks Intervals.icu nothing until the day's share has room for a whole message", async () => {
    let sent = 0
    const counted: typeof fetch = (input, init) => {
      sent += 1
      return fetcher(input, init)
    }
    const measured: MeasuredActivity[] = []

    const measuring = await measureActivities({
      ...(await portsFor()),
      budget: backgroundBudget(90_000),
      intervals: {
        ...httpIntervalsActivities(INTERVALS_URL, counted),
        ...httpIntervalsMeasures(INTERVALS_URL, counted),
      },
      toMeasure: async (limit) => waiting.slice(0, limit),
      write: async (_connectedAt, found) => {
        measured.push(...found)
      },
    })

    expect(measuring).toMatchObject({ outcome: 'unavailable' })
    expect(sent).toBe(0)
    expect(measured).toEqual([])
  })
})
