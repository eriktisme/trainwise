import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { onFixedWeekday } from '@/tests/weekdays'

import {
  postgresDeliveryLease,
  postgresAthletesDeliveries,
} from './adapters/deliveries-postgres'
import { postgresAthletesConnections } from './adapters/postgres'
import { webCryptoSecrets } from './adapters/secrets'
import { INTERVALS, INTERVALS_SCOPE } from './domain/connection'
import { deliverIntervalsWorkouts } from './index'

const KEY = 'cd'.repeat(32)
const DAY_MS = 24 * 60 * 60 * 1000
const PROVIDER_ATHLETE = 'i4242'
const EVERY_DAY = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const

let ownerUrl: string
let api: Connection
let jobs: JobsConnection
let server: Server
let intervalsUrl: string
// What the stand-in for Intervals.icu does with each upsert it is sent.
let onUpsert: () => Promise<number>
let upserts: number

const budget = { reserve: async () => Date.now(), pauseUntil: async () => {} }

const bodyOf = async (request: IncomingMessage) => {
  let body = ''
  for await (const chunk of request) body += String(chunk)
  return body
}

// An Athlete with an approved plan of a workout a day, connected to the stand-in.
const connectedAthlete = async (userId: string) =>
  api.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await setAvailability(athlete, {
      hoursPerWeek: 6,
      preferredDays: EVERY_DAY.map((day) => ({ day, times: ['morning'] })),
      doubleDays: [],
      gymAccess: false,
    })
    // Something to train for, so the plan holds runs.
    await addGoalEvent(
      athlete,
      {
        id: uuidv7(),
        name: 'Spring half',
        date: new Date(Date.now() + 70 * DAY_MS).toISOString().slice(0, 10),
        sport: 'running',
        distanceMeters: 21_097,
        priority: 'A',
        minimumTarget: { kind: 'finish' },
        stretchTarget: null,
      },
      { id: uuidv7(), createdAt: new Date() }
    )
    const id = uuidv7()
    await draftSeasonPlan(athlete, {
      id,
      startsOn: new Date().toISOString().slice(0, 10),
    })
    await approveSeasonPlan(athlete, { id })
    const secrets = await webCryptoSecrets(KEY)
    await postgresAthletesConnections(athlete).save({
      provider: INTERVALS,
      providerAthleteId: PROVIDER_ATHLETE,
      scope: INTERVALS_SCOPE,
      sealedAccessToken: await secrets.sealToken('token', athlete.athleteId),
      connectedAt: new Date(),
      lostAt: null,
    })
    return athlete.athleteId
  })

const deliver = (athleteId: string) =>
  deliverIntervalsWorkouts(
    jobs,
    athleteId,
    {
      intervalsUrl,
      hevyUrl: intervalsUrl,
      hevyAuth: {
        authUrl: intervalsUrl,
        clientId: 'none',
        clientSecret: 'none',
      },
      tokenKey: KEY,
    },
    budget
  )

const deliveriesOf = (userId: string) =>
  api.asUser(userId, async (user) =>
    postgresAthletesDeliveries(await signIn(user), INTERVALS).list()
  )

onFixedWeekday()

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
  jobs = await connect(
    localJobsUrl(environment.services.postgres?.address ?? ''),
    { login: 'jobs' }
  )
  server = createServer(async (request, response) => {
    const sent = JSON.parse(await bodyOf(request)) as { external_id: string }[]
    if (request.url?.includes('/events/bulk?') !== true) {
      response.writeHead(200).end('[]')
      return
    }
    upserts += 1
    const status = await onUpsert()
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(
      JSON.stringify(
        sent.map((event, at) => ({
          id: at + 1,
          external_id: event.external_id,
        }))
      )
    )
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  intervalsUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

beforeEach(() => {
  upserts = 0
  onUpsert = async () => 200
})

afterAll(async () => {
  server.close()
  await api.close()
  await jobs.close()
})

describe("sending an Athlete's Workouts, run against run", () => {
  it('sends nothing while another run for the Athlete is sending, and leaves the lease free once it is done', async () => {
    const athleteId = await connectedAthlete('user_two_runs')
    let second: Promise<{ outcome: string }> | undefined
    onUpsert = async () => {
      second ??= deliver(athleteId)
      await second
      return 200
    }

    const first = await deliver(athleteId)
    onUpsert = async () => 200
    const third = await deliver(athleteId)

    expect(first.outcome).toBe('delivered')
    expect(await second).toEqual({ outcome: 'busy' })
    expect(third.outcome).toBe('in step')
    expect(upserts).toBe(1)
  })

  it("puts one failure, however often it repeats, and what then arrived in the account's history", async () => {
    const userId = 'user_failing_then_sent'
    const athleteId = await connectedAthlete(userId)
    onUpsert = async () => 503
    await deliver(athleteId)
    await deliver(athleteId)
    onUpsert = async () => 200
    await deliver(athleteId)
    await deliver(athleteId)

    const history = await asOwner(
      ownerUrl,
      `select kind, failure, array_agg(delivery_date::text order by delivery_date) as dates
       from athletes.account_history where athlete_id = $1 and kind like 'delivery %'
       group by recorded_at, kind, failure order by recorded_at`,
      [athleteId]
    )
    const dates = (await deliveriesOf(userId)).map(({ date }) => date)

    expect(dates).not.toEqual([])
    expect(history).toEqual([
      { kind: 'delivery failed', failure: 'unreachable', dates },
      { kind: 'delivery sent', failure: null, dates },
    ])
  })

  it('puts back nothing a disconnect forgot while a run was sending', async () => {
    const userId = 'user_left_mid_send'
    const athleteId = await connectedAthlete(userId)
    onUpsert = async () => {
      await api.asUser(userId, async (user) => {
        const athlete = await signIn(user)
        await postgresAthletesConnections(athlete).take(INTERVALS)
        await postgresAthletesDeliveries(athlete, INTERVALS).forgetAll()
      })
      return 503
    }

    const delivering = await deliver(athleteId)

    expect(delivering.outcome).toBe('unavailable')
    expect(await deliveriesOf(userId)).toEqual([])
  })

  it('lets a run take over a lease that ran out, and the run that held it then saves nothing', async () => {
    const userId = 'user_stalled_run'
    await connectedAthlete(userId)
    const stalledId = uuidv7()
    const answers = await api.asUser(userId, async (user) => {
      const lease = postgresDeliveryLease(await signIn(user), INTERVALS)
      const stalled = await lease.claim(stalledId, -1)
      if (stalled.outcome !== 'claimed') throw new Error('Not claimed.')
      const taken = await lease.claim(uuidv7(), 60_000)
      return {
        taken: taken.outcome,
        stalled: await lease.holds({
          id: stalledId,
          connectedAt: stalled.connectedAt,
        }),
      }
    })

    expect(answers).toEqual({ taken: 'claimed', stalled: 'lost' })
  })
})
