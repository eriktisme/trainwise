import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { IntervalsAuthorization, UpdatePage } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { connect } from '@/domain/db/connection'
import { askForThresholds } from '../../workers/jobs/src/thresholds'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  DEFAULT_RESTING_HEART_RATE,
  defaultSportSettings,
} from '@/tests/fake-intervals/sport-settings'
import { approveAt } from '@/tests/intervals'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { command, sendCommands } from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
const USER = 'user_with_thresholds'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let jobsUrl: string
let api: string
let intervals: string

const as = async (path: string, init: RequestInit = {}) =>
  fetch(`${api}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(USER)}`,
      'Content-Type': 'application/json',
    },
  })

const manual = (input: string) => fetch(input, { redirect: 'manual' })

const thresholdPowerStored = () =>
  `select s.threshold_power from athletes.sport_thresholds s
   join athletes.athletes a on a.id = s.athlete_id
   where a.user_id = '${USER}' and s.sport = 'cycling'`

// Connects as a phone does; connecting asks the jobs Worker for the Thresholds.
beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  jobsUrl = database.jobsUrl
  api = environment.services.api?.url ?? ''
  intervals = environment.services.intervals?.url ?? ''
  await sendCommands(environment, clerk, USER, [
    command('answerConsent', {
      consent: 'health data',
      agreed: true,
      wording: 1,
    }),
  ])
  const started = await as('/v1/providers/intervals/authorize', {
    method: 'POST',
  })
  const { authorizeUrl } = IntervalsAuthorization.parse(await started.json())
  const backAtApi = await approveAt(authorizeUrl, manual)
  const intoApp = new URL(
    (await manual(backAtApi.toString())).headers.get('Location') ?? ''
  ).searchParams
  const connected = await as('/v1/providers/intervals', {
    method: 'PUT',
    body: JSON.stringify({
      code: intoApp.get('code'),
      state: intoApp.get('state'),
    }),
  })
  if (connected.status !== 200)
    throw new Error(`Connecting answered ${connected.status}.`)
  await waitForRows(ownerUrl, thresholdPowerStored(), (rows) => rows.length > 0)
})

const thresholdsOnThePhone = async () =>
  UpdatePage.parse(await (await as('/v1/updates')).json()).thresholds

const historyOnThePhone = async () =>
  UpdatePage.parse(await (await as('/v1/updates')).json()).thresholdHistory

// Intervals.icu's settings for the first Sport whose types include `type`, as the fake holds them.
const atIntervals = (type: string) => {
  const found = defaultSportSettings().find((each) => each.types.includes(type))
  if (found === undefined) throw new Error(`The fake has no ${type}.`)
  return found
}

const zones = (
  ceilings: readonly number[] | null,
  names: readonly string[] | null
) =>
  (ceilings ?? []).map((ceiling, index) => ({
    name: names?.[index] ?? null,
    upTo: ceiling === 999 ? null : ceiling,
  }))

describe('the Thresholds and Zones', () => {
  it('reach the phone exactly as Intervals.icu holds them, for running and cycling', async () => {
    const run = atIntervals('Run')
    const ride = atIntervals('Ride')

    const thresholds = await thresholdsOnThePhone()

    expect(thresholds?.restingHeartRate).toBe(DEFAULT_RESTING_HEART_RATE)
    expect(thresholds?.sports).toEqual([
      {
        sport: 'running',
        thresholdPace: run.threshold_pace,
        thresholdPower: null,
        thresholdHeartRate: run.lthr,
        maxHeartRate: run.max_hr,
        paceZones: zones(run.pace_zones, run.pace_zone_names),
        powerZones: [],
        heartRateZones: zones(run.hr_zones, run.hr_zone_names),
        setAt: new Date(run.updated).toISOString(),
      },
      {
        sport: 'cycling',
        thresholdPace: null,
        thresholdPower: ride.ftp,
        thresholdHeartRate: ride.lthr,
        maxHeartRate: ride.max_hr,
        paceZones: [],
        powerZones: zones(ride.power_zones, ride.power_zone_names),
        heartRateZones: zones(ride.hr_zones, ride.hr_zone_names),
        setAt: new Date(ride.updated).toISOString(),
      },
    ])
  })

  it('follow a change the Athlete makes at Intervals.icu, from the nightly run', async () => {
    const { issued } = (await (
      await fetch(`${intervals}/_fake/tokens`)
    ).json()) as { issued: string[] }
    const changed = await fetch(
      `${intervals}/api/v1/athlete/0/sport-settings/Ride`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${issued.at(-1)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ftp: 261 }),
      }
    )
    expect(changed.status).toBe(200)

    await runCron(environment, NIGHTLY)

    await waitForRows(ownerUrl, thresholdPowerStored(), (rows) =>
      rows.some((row) => row.threshold_power === 261)
    )
    const cycling = (await thresholdsOnThePhone())?.sports.find(
      (sport) => sport.sport === 'cycling'
    )
    expect(cycling?.thresholdPower).toBe(261)
    const ride = atIntervals('Ride')
    expect(
      (await historyOnThePhone())
        ?.filter((change) => change.measure === 'power')
        .map(({ sport, value }) => ({ sport, value }))
    ).toEqual([
      { sport: 'cycling', value: ride.ftp },
      { sport: 'cycling', value: 261 },
    ])
    // Once when first copied and once for the change, each sent on to draft the Season Plan again.
    await waitForRows(
      ownerUrl,
      `select m.relayed_at from outbox.messages m
       join athletes.athletes a on a.id = m.athlete_id
       where a.user_id = '${USER}' and m.type = 'season plan inputs changed'`,
      (rows) =>
        rows.length === 2 && rows.every((row) => row.relayed_at !== null)
    )
  })

  it('are asked for once a night, however often the step runs again', async () => {
    const asked = `select count(*)::int as count from outbox.messages m
      join athletes.athletes a on a.id = m.athlete_id
      where a.user_id = '${USER}' and m.type = 'sync thresholds'`
    const count = async () => Number((await asOwner(ownerUrl, asked))[0]?.count)
    const jobs = await connect(jobsUrl, { login: 'jobs' })
    try {
      // A past day of its own, so neither the real nightly run nor an earlier test run has asked already.
      const day = new Date(
        Date.UTC(1990, 0, 1 + Math.floor(Math.random() * 3650))
      )
        .toISOString()
        .slice(0, 10)
      const before = await count()
      await askForThresholds(jobs, day)
      await askForThresholds(jobs, day)
      expect(await count()).toBe(before + 1)
    } finally {
      await jobs.close()
    }
  })
})
