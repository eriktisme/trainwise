import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { webCryptoSecrets } from '@/domain/contexts/providers/adapters/secrets'
import { connect, type JobsConnection } from '@/domain/db/connection'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import {
  type LocalDatabase,
  migratedDatabase,
  withSeedConnections,
} from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { deliverSyncThresholds } from '../../workers/jobs/src/thresholds'

const KEY = 'ef'.repeat(32)
const SYNTHETIC_USER = 'user_synthetic_thresholds'
// Nothing listens here, so a request that went out would fail rather than pass unseen.
const NOWHERE = 'http://127.0.0.1:9'

let database: LocalDatabase
let jobs: JobsConnection
let athleteId: string

const storedThresholds = () =>
  asOwner(
    database.ownerUrl,
    `select s.sport, s.threshold_power, p.thresholds_mirrored_at
     from athletes.sport_thresholds s
     join athletes.athlete_profiles p on p.athlete_id = s.athlete_id
     where s.athlete_id = $1 order by s.sport`,
    [athleteId]
  )

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  database = await migratedDatabase(environment)
  await withSeedConnections(database, (connections) =>
    seedSyntheticAthletes(
      connections,
      syntheticUsers(`two-event=${SYNTHETIC_USER}`),
      { seed: 'synthetic-thresholds', endsOn: new Date('2026-12-07') }
    )
  )
  const [found] = await asOwner(
    database.ownerUrl,
    'select id from athletes.athletes where user_id = $1',
    [SYNTHETIC_USER]
  )
  athleteId = String(found?.id)
  // A Connection with a token that opens, so only the refusal to act for a Synthetic Athlete keeps the Sync from fetching.
  const secrets = await webCryptoSecrets(KEY)
  await asOwner(
    database.ownerUrl,
    `insert into providers.connections
       (athlete_id, provider, provider_athlete_id, scope, sealed_access_token, connected_at)
     values ($1, 'intervals.icu', 'i1', 'SETTINGS:READ', $2, now())`,
    [athleteId, await secrets.sealToken('a-token', athleteId)]
  )
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(async () => {
  await jobs.close()
})

describe('a Sync of Thresholds for a Synthetic Athlete', () => {
  it('fetches nothing and writes nothing, since a job never acts for one', async () => {
    const before = await storedThresholds()
    let reserved = 0

    const delivered = await deliverSyncThresholds(
      jobs,
      {
        intervalsUrl: NOWHERE,
        hevyUrl: NOWHERE,
        hevyAuth: { authUrl: NOWHERE, clientId: 'none', clientSecret: 'none' },
        tokenKey: KEY,
      },
      {
        reserve: async () => {
          reserved += 1
          return Date.now()
        },
        pauseUntil: async () => {},
      },
      {
        id: uuidv7(),
        athleteId,
        type: 'sync thresholds',
        payload: {},
      }
    )

    expect(delivered.outcome).toBe('not connected')
    expect(reserved).toBe(0)
    expect(before).not.toEqual([])
    expect(await storedThresholds()).toEqual(before)
  })
})
