import { readFile } from 'node:fs/promises'

import { startTestEnvironment } from '@evandam93/dev-env'
import { Client } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { mirrorThresholds, signIn } from '@/domain/contexts/athletes'
import {
  actForUser,
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner, waitForRows } from '@/tests/jobs'

let ownerUrl: string
let connection: Connection
let jobs: JobsConnection
// A second login, since a connection runs one transaction at a time, as the jobs Worker's do per message.
let otherJobs: JobsConnection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
  otherJobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(async () => {
  await connection.close()
  await jobs.close()
  await otherJobs.close()
})

const ride = (thresholdPower: number) => ({
  sport: 'cycling',
  thresholdPace: null,
  thresholdPower,
  thresholdHeartRate: null,
  paceZones: [],
  powerZones: [],
  heartRateZones: [],
})

// The migration's statements from lifting FORCE to the filling of the past, run again on rows of the test's own.
const backfill = async () => {
  const migration = await readFile(
    new URL(
      '../../db/migrations/20261217160630_threshold_history_access/migration.sql',
      import.meta.url
    ),
    'utf8'
  )
  return migration
    .slice(migration.indexOf('-- FORCE holds the owner'))
    .split('--> statement-breakpoint')
}

describe('filling the Threshold history from the past', () => {
  it('orders a Forecast by when it was worked out, so a Threshold raised after a redraft that day never seems to drop', async () => {
    const athleteId = uuidv7()
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    try {
      // The local owner is a superuser, past every policy, so the rows below need no lifting of FORCE.
      await client.query('begin')
      await client.query(
        `insert into athletes.athletes (id, user_id, created_at) values ($1, $2, now())`,
        [athleteId, `user_${athleteId}`]
      )
      // 280 W in a redraft at 07:00, then 290 W from 08:00, the Forecasts worked out that morning with it.
      await client.query(
        `insert into planning.season_plan_versions (id, athlete_id, engine_version, engine_input, plan, drafted_at)
         values ($1, $2, '1', $3, '{}', '2026-11-10T07:00:00Z')`,
        [uuidv7(), athleteId, { thresholds: [ride(280)] }]
      )
      await client.query(
        `insert into planning.forecasts (athlete_id, goal_event_id, week_of, day, engine_version, engine_input, forecast, worked_out_at)
         values ($1, $2, '2026-11-09', '2026-11-10', '1', $3, '{}', '2026-11-10T08:00:00Z')`,
        [athleteId, uuidv7(), { thresholds: [{ ...ride(290), setOn: null }] }]
      )
      await client.query(
        `insert into athletes.sport_thresholds (athlete_id, sport, threshold_power, pace_zones, power_zones, heart_rate_zones)
         values ($1, 'cycling', 290, '[]', '[]', '[]')`,
        [athleteId]
      )
      for (const statement of await backfill()) await client.query(statement)
      const { rows } = await client.query(
        `select value, set_at from athletes.threshold_history where athlete_id = $1 order by set_at`,
        [athleteId]
      )

      expect(rows).toEqual([
        { value: 280, set_at: new Date('2026-11-10T07:00:00Z') },
        { value: 290, set_at: new Date('2026-11-10T08:00:00Z') },
      ])
    } finally {
      await client.query('rollback')
      await client.end()
    }
  })
})

describe('mirroring the Thresholds twice at once', () => {
  it('keeps each change once, the second mirror waiting for the first', async () => {
    const user = `user_${uuidv7()}`
    const athleteId = await connection.asUser(
      user,
      async (scope) => (await signIn(scope)).athleteId
    )
    const thresholds = {
      restingHeartRate: null,
      weightKilograms: null,
      sports: [
        {
          ...ride(250),
          sport: 'cycling' as const,
          maxHeartRate: null,
          setAt: null,
        },
      ],
    }
    let mirrored!: () => void
    const firstMirrored = new Promise<void>((resolve) => {
      mirrored = resolve
    })
    let release!: () => void
    const released = new Promise<void>((resolve) => {
      release = resolve
    })

    const first = jobs[actForUser](user, async (scope) => {
      await mirrorThresholds(
        scope.forAthlete(athleteId),
        thresholds,
        new Date('2026-11-10T03:00:00Z')
      )
      mirrored()
      await released
    })
    await firstMirrored
    const second = otherJobs[actForUser](user, (scope) =>
      mirrorThresholds(
        scope.forAthlete(athleteId),
        thresholds,
        new Date('2026-11-10T03:00:01Z')
      )
    )
    await waitForRows(
      ownerUrl,
      `select pid from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock'`,
      (rows) => rows.length > 0
    )
    release()
    await Promise.all([first, second])

    expect(
      await asOwner(
        ownerUrl,
        `select count(*)::int as count from athletes.threshold_history where athlete_id = $1`,
        [athleteId]
      )
    ).toEqual([{ count: 1 }])
  })
})
