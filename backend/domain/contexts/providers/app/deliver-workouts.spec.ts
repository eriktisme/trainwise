import { beforeEach, describe, expect, it } from 'vitest'

import type {
  EnduranceWorkout,
  GoalEvent,
  GoalEventWorkout,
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
let goalEvents: GoalEvent[]
let deliveries: Map<string, Delivery>
let asked: number
let lease: string | null
let leases: number
let onRequest: (path: string) => Promise<void>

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

const race = (
  date: string,
  priority: GoalEvent['priority'],
  name: string
): GoalEventWorkout => {
  const id = `goal-${name}`
  goalEvents.push({
    id,
    name,
    date,
    sport: 'running',
    distanceMeters: 10_000,
    priority,
    minimumTarget: { kind: 'finish' },
    stretchTarget: null,
  })
  return {
    kind: 'goal-event',
    date,
    sport: 'running',
    goalEventId: id,
    reasons: [],
  }
}

const planOf = (
  ...workouts: (EnduranceWorkout | StrengthWorkout | GoalEventWorkout)[]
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

const urlOf = (input: Parameters<typeof fetch>[0]): string =>
  input instanceof Request
    ? input.url
    : input instanceof URL
      ? input.href
      : input

const counted: typeof fetch = async (input, init) => {
  asked += 1
  await onRequest(new URL(urlOf(input)).pathname)
  return fetcher(input, init)
}

const portsFor = async (
  now = NOW,
  timeZone: string | null = null,
  done: readonly string[] = []
): Promise<DeliverWorkoutsPorts> => ({
  athleteId: ATHLETE,
  connections: {
    find: async () => connection,
    markLost: async () => {},
  },
  secrets: await webCryptoSecrets(KEY),
  account: httpIntervalsAthlete(INTERVALS_URL, counted),
  calendar: httpIntervalsCalendar(INTERVALS_URL, counted),
  newLeaseId: () => `lease-${(leases += 1)}`,
  claim: async (id) => {
    if (connection === undefined) return { outcome: 'not connected' }
    if (lease !== null && lease !== id) return { outcome: 'busy' }
    lease = id
    return { outcome: 'claimed', ...connection }
  },
  read: async () => ({
    approved: { versionId: 'v1', plan, goalEvents },
    deliveries: [...deliveries.values()],
    timeZone,
  }),
  doneOn: async (day) => done.includes(day),
  mark: async (held, marked) => {
    if (lease !== held.id) return false
    for (const each of marked) deliveries.set(each.key, each)
    return true
  },
  settle: async (held, _versionId, { sent, forgotten }) => {
    if (lease !== held.id) return false
    for (const each of sent) deliveries.set(each.key, each)
    for (const key of forgotten) deliveries.delete(key)
    return true
  },
  release: async (held) => {
    if (lease === held.id) lease = null
  },
  budget: { reserve: async () => now, pauseUntil: async () => {} },
  now: () => now,
  sleep: async () => {},
})

const calendar = async () =>
  (
    (await (await fetcher(`${INTERVALS_URL}/_fake/events`)).json()) as {
      events: {
        id: number
        category: string
        name: string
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
  goalEvents = []
  deliveries = new Map()
  asked = 0
  lease = null
  leases = 0
  onRequest = async () => {}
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

  it('puts each Goal Event of the next seven days on the calendar as a race of its Priority', async () => {
    plan = planOf(
      race('2027-01-05', 'A', 'City 10K'),
      race('2027-01-07', 'B', 'Club 5K'),
      race('2027-01-09', 'C', 'Park run')
    )

    await deliverWorkouts(await portsFor())

    expect(
      (await calendar()).map(({ start_date_local, category, name }) => [
        start_date_local,
        category,
        name,
      ])
    ).toEqual([
      ['2027-01-05T00:00:00', 'RACE_A', 'City 10K'],
      ['2027-01-07T00:00:00', 'RACE_B', 'Club 5K'],
      ['2027-01-09T00:00:00', 'RACE_C', 'Park run'],
    ])
  })

  it('never changes a day that may already be past for the Athlete', async () => {
    // Sunday 09:00 UTC: Sunday is still to come in Honolulu, but past by Monday in Auckland.
    plan = planOf(ride('2027-01-03'))
    await deliverWorkouts(await portsFor(NOW - 24 * 60 * 60 * 1000))

    plan = planOf(ride('2027-01-04'))
    await deliverWorkouts(await portsFor())

    expect(
      (await calendar()).map(({ start_date_local }) => start_date_local)
    ).toEqual(['2027-01-03T00:00:00', '2027-01-04T00:00:00'])
  })

  it("never changes the Athlete's yesterday, approving just after their midnight", async () => {
    plan = planOf(ride('2027-01-03'), ride('2027-01-04'))
    // Sunday 12:00 in Amsterdam, then Monday 00:30 there, still Sunday in UTC.
    await deliverWorkouts(
      await portsFor(Date.parse('2027-01-03T11:00:00Z'), 'Europe/Amsterdam')
    )

    plan = planOf(ride('2027-01-03', 90), ride('2027-01-04', 90))
    await deliverWorkouts(
      await portsFor(Date.parse('2027-01-03T23:30:00Z'), 'Europe/Amsterdam')
    )

    expect(
      (await calendar()).map(({ start_date_local, moving_time }) => [
        start_date_local,
        moving_time,
      ])
    ).toEqual([
      ['2027-01-03T00:00:00', 60 * 60],
      ['2027-01-04T00:00:00', 90 * 60],
    ])
  })

  it("brings a change to the Athlete's today to the watch, once it knows where they are", async () => {
    plan = planOf(ride('2027-01-04'))
    // Monday 12:00 in Amsterdam, when Monday may already be past in Auckland.
    const noon = Date.parse('2027-01-04T11:00:00Z')

    await deliverWorkouts(await portsFor(noon))
    const unknown = await calendar()
    await deliverWorkouts(await portsFor(noon, 'Europe/Amsterdam'))

    expect(unknown).toEqual([])
    expect(
      (await calendar()).map(({ start_date_local }) => start_date_local)
    ).toEqual(['2027-01-04T00:00:00'])
  })

  it("leaves today's event as it is once its Workout is done", async () => {
    plan = planOf(ride('2027-01-04'), ride('2027-01-05'))
    // Monday 07:00 in Amsterdam, then the evening after the morning's ride.
    await deliverWorkouts(
      await portsFor(Date.parse('2027-01-04T06:00:00Z'), 'Europe/Amsterdam')
    )

    plan = planOf(ride('2027-01-05', 90))
    await deliverWorkouts(
      await portsFor(Date.parse('2027-01-04T18:00:00Z'), 'Europe/Amsterdam', [
        '2027-01-04',
      ])
    )

    expect(
      (await calendar()).map(({ start_date_local, moving_time }) => [
        start_date_local,
        moving_time,
      ])
    ).toEqual([
      ['2027-01-04T00:00:00', 60 * 60],
      ['2027-01-05T00:00:00', 90 * 60],
    ])
  })

  it('still removes an event of a day past where the Athlete was, once they flew west to where it is today', async () => {
    plan = planOf(ride('2027-01-04'))
    // Monday 08:00 in Auckland, then Tuesday 08:00 there, then Monday 09:00 in Honolulu.
    await deliverWorkouts(
      await portsFor(Date.parse('2027-01-03T19:00:00Z'), 'Pacific/Auckland')
    )
    await deliverWorkouts(
      await portsFor(Date.parse('2027-01-04T19:00:00Z'), 'Pacific/Auckland')
    )

    plan = planOf()
    await deliverWorkouts(
      await portsFor(Date.parse('2027-01-04T19:00:00Z'), 'Pacific/Honolulu')
    )

    expect(await calendar()).toEqual([])
  })

  it('forgets the Deliveries of days past everywhere, even with nothing to send', async () => {
    plan = planOf(ride('2027-01-04'))
    await deliverWorkouts(await portsFor())
    deliveries.set('2026-12-28/0', {
      key: '2026-12-28/0',
      date: '2026-12-28',
      status: 'sent',
      failure: null,
      eventId: '1',
      content: null,
    })

    const outcome = await deliverWorkouts(await portsFor())

    expect(outcome.outcome).toBe('in step')
    expect(statuses().map(({ key }) => key)).toEqual(['2027-01-04/0'])
  })

  it('keeps the event ID it knew when Intervals.icu answers an update without its external ID', async () => {
    plan = planOf(ride('2027-01-04'))
    await deliverWorkouts(await portsFor())
    const [before] = await calendar()
    const answerWithoutExternalIds = fetcher
    fetcher = async (input, init) => {
      const response = await answerWithoutExternalIds(input, init)
      if (!urlOf(input).includes('/events/bulk?')) return response
      const events = (await response.json()) as object[]
      return Response.json(
        events.map((event) => ({ ...event, external_id: null }))
      )
    }

    plan = planOf(ride('2027-01-04', 90))
    const outcome = await deliverWorkouts(await portsFor())

    expect(outcome.outcome).toBe('delivered')
    expect(deliveries.get('2027-01-04/0')).toMatchObject({
      status: 'sent',
      eventId: String(before?.id),
    })
  })

  it('sends nothing while another run for the Athlete is sending, so an older plan never lands last', async () => {
    plan = planOf(ride('2027-01-04'))
    let second: Promise<unknown> = Promise.resolve()
    onRequest = async (path) => {
      if (path.endsWith('/events/bulk')) {
        onRequest = async () => {}
        second = deliverWorkouts(await portsFor())
      }
    }

    await deliverWorkouts(await portsFor())

    expect(await second).toEqual({ outcome: 'busy' })
    expect(asked).toBe(1)
  })
})
