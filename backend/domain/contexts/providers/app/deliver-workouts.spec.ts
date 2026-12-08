import { beforeEach, describe, expect, it } from 'vitest'

import type {
  EnduranceWorkout,
  SeasonPlan,
  Step,
  StrengthWorkout,
} from '@/domain/engine'
import { FAKE_CLIENT, fakeIntervals } from '@/tests/fake-intervals/app'
import { approveAt, inMemory } from '@/tests/intervals'

import { httpIntervals } from '../adapters/intervals'
import { httpIntervalsAthlete } from '../adapters/intervals-athlete'
import { httpIntervalsCalendar } from '../adapters/intervals-calendar'
import { webCryptoSecrets } from '../adapters/secrets'
import type { StoredConnection } from '../domain/connection'
import type { Delivery } from '../domain/delivery'
import { finishConnecting, startConnecting } from './connect'
import { type DeliverWorkoutsPorts, deliverWorkouts } from './deliver-workouts'

const KEY = 'ab'.repeat(32)
const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const REDIRECT = 'https://api.example/providers/intervals/return'
const INTERVALS_URL = 'https://intervals.example'
// 09:00 UTC on a Monday, so the days kept in step run from the Sunday before to the Sunday after.
const NOW = Date.parse('2027-01-04T09:00:00Z')

let fetcher: ReturnType<typeof inMemory>
let connection: StoredConnection | undefined
let plan: SeasonPlan
let deliveries: Map<string, Delivery>
let asked: number

const step = (kind: Step['kind'], minutes: number, watts: number): Step => ({
  kind,
  minutes,
  intensity: 'endurance',
  targets: {
    power: { low: watts, high: watts + 20 },
    pace: null,
    heartRate: null,
    zone: null,
  },
})

const ride = (date: string, minutes = 60): EnduranceWorkout => ({
  kind: 'easy',
  date,
  sport: 'cycling',
  template: 'endurance-ride',
  minutes,
  trainingLoad: 40,
  warmUp: null,
  main: step('steady', minutes, 150),
  coolDown: null,
  reasons: [],
})

const run = (date: string): EnduranceWorkout => ({
  kind: 'easy',
  date,
  sport: 'running',
  template: 'easy-run',
  minutes: 40,
  trainingLoad: 30,
  warmUp: null,
  main: {
    kind: 'steady',
    minutes: 40,
    intensity: 'endurance',
    targets: {
      power: null,
      pace: { low: 300, high: 330 },
      heartRate: null,
      zone: null,
    },
  },
  coolDown: null,
  reasons: [],
})

const strength = (date: string): StrengthWorkout => ({
  kind: 'strength',
  date,
  sport: 'strength',
  template: 'strength-maintenance',
  minutes: 30,
  trainingLoad: 15,
  exercises: ['back squat 3x6'],
  reasons: [],
})

const planOf = (
  ...workouts: (EnduranceWorkout | StrengthWorkout)[]
): SeasonPlan => ({
  engineVersion: 'test',
  startsOn: '2027-01-04',
  phases: [
    {
      kind: 'base',
      startsOn: '2027-01-04',
      endsOn: '2027-01-17',
      reasons: [],
      weeks: [
        {
          startsOn: '2027-01-04',
          kind: 'loading',
          ceiling: 400,
          target: 300,
          trainingLoad: 300,
          minutes: 300,
          workouts,
          reasons: [],
        },
      ],
    },
  ],
  tradeOffs: [],
})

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
    now: () => new Date(NOW),
  }
  const back = await approveAt(await startConnecting(ports, REDIRECT), fetcher)
  await finishConnecting(ports, {
    code: back.searchParams.get('code') ?? '',
    state: back.searchParams.get('state') ?? '',
    redirectUri: REDIRECT,
  })
}

const counted: typeof fetch = (input, init) => {
  asked += 1
  return fetcher(input, init)
}

const portsFor = async (): Promise<DeliverWorkoutsPorts> => ({
  athleteId: ATHLETE,
  connections: {
    find: async () => connection,
    markLost: async () => {},
  },
  secrets: await webCryptoSecrets(KEY),
  account: httpIntervalsAthlete(INTERVALS_URL, counted),
  calendar: httpIntervalsCalendar(INTERVALS_URL, counted),
  read: async () => ({
    approved: { versionId: 'v1', plan },
    deliveries: [...deliveries.values()],
  }),
  mark: async (marked) => {
    for (const each of marked) deliveries.set(each.key, each)
  },
  settle: async (_connectedAt, _versionId, { sent, forgotten }) => {
    for (const each of sent) deliveries.set(each.key, each)
    for (const key of forgotten) deliveries.delete(key)
  },
  budget: { reserve: async () => NOW, pauseUntil: async () => {} },
  now: () => NOW,
  sleep: async () => {},
})

const calendar = async () =>
  (
    (await (await fetcher(`${INTERVALS_URL}/_fake/events`)).json()) as {
      events: {
        id: number
        start_date_local: string
        type: string
        moving_time: number
      }[]
    }
  ).events

const statuses = () =>
  [...deliveries.values()].map(({ key, status, failure }) => ({
    key,
    status,
    failure,
  }))

beforeEach(async () => {
  connection = undefined
  deliveries = new Map()
  asked = 0
  await connected()
})

describe('sending Workouts to the watch', () => {
  it('puts each run and ride of the next seven days on the calendar once, however often it is sent, and keeps strength in the app', async () => {
    plan = planOf(
      ride('2027-01-04'),
      run('2027-01-05'),
      strength('2027-01-05'),
      run('2027-01-14')
    )

    const first = await deliverWorkouts(await portsFor())
    const second = await deliverWorkouts(await portsFor())
    // Even a Delivery that lost what it stored sends the same events again, never more.
    deliveries.clear()
    await deliverWorkouts(await portsFor())

    expect([first.outcome, second.outcome]).toEqual(['delivered', 'in step'])
    expect(
      (await calendar()).map(({ start_date_local, type }) => [
        start_date_local,
        type,
      ])
    ).toEqual([
      ['2027-01-04T00:00:00', 'Ride'],
      ['2027-01-05T00:00:00', 'Run'],
    ])
    expect(statuses()).toEqual([
      { key: '2027-01-04/0', status: 'sent', failure: null },
      { key: '2027-01-05/0', status: 'sent', failure: null },
    ])
  })

  it('updates a changed Workout in place and deletes one no longer planned', async () => {
    plan = planOf(ride('2027-01-04'), run('2027-01-06'))
    await deliverWorkouts(await portsFor())
    const [before] = await calendar()

    plan = planOf(ride('2027-01-04', 90))
    const outcome = await deliverWorkouts(await portsFor())

    expect(outcome.outcome).toBe('delivered')
    expect(await calendar()).toEqual([
      expect.objectContaining({ id: before?.id, moving_time: 90 * 60 }),
    ])
    expect(statuses().map(({ key }) => key)).toEqual(['2027-01-04/0'])
  })

  it('says a send failed while Intervals.icu is down, and the next try gets it there', async () => {
    plan = planOf(ride('2027-01-04'))
    await fetcher(`${INTERVALS_URL}/_fake/events/fail`, {
      method: 'POST',
      body: JSON.stringify({ status: 503, times: 1 }),
    })

    const failed = await deliverWorkouts(await portsFor())
    const afterFailure = statuses()
    const retried = await deliverWorkouts(await portsFor())

    expect(failed.outcome).toBe('unavailable')
    expect(afterFailure).toEqual([
      { key: '2027-01-04/0', status: 'failed', failure: 'unreachable' },
    ])
    expect(retried.outcome).toBe('delivered')
    expect(statuses()).toEqual([
      { key: '2027-01-04/0', status: 'sent', failure: null },
    ])
    expect(await calendar()).toHaveLength(1)
  })

  it('asks nothing of a Connection made before TrainWise could write the calendar, and says why', async () => {
    plan = planOf(ride('2027-01-04'))
    connection = connection && { ...connection, scope: 'ACTIVITY:READ' }

    const outcome = await deliverWorkouts(await portsFor())

    expect(outcome.outcome).toBe('no calendar access')
    expect(asked).toBe(0)
    expect(statuses()).toEqual([
      { key: '2027-01-04/0', status: 'failed', failure: 'no calendar access' },
    ])
  })
})
