import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete, signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { recordActivitiesFrom } from '@/domain/contexts/training'

import type { StoredConnection } from './domain/connection'
import { postgresAthletesImports } from './adapters/imports-postgres'
import { postgresAthletesConnections } from './adapters/postgres'

// None of these queries filters by athlete: they are the buggy ones row-level security exists for.
const INSUFFICIENT_PRIVILEGE = '42501'

let environment: TestEnvironment
let ownerUrl: string
let connection: Connection
let first: string

const connectionFor = (token: string): StoredConnection => ({
  provider: 'intervals.icu',
  providerAthleteId: 'i100001',
  scope: 'ACTIVITY:READ',
  sealedAccessToken: token,
  connectedAt: new Date('2027-01-12T18:00:00Z'),
  lostAt: null,
})

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
  first = await connection.asUser('user_first', async (user) => {
    const athlete = await signIn(user)
    await postgresAthletesConnections(athlete).save(connectionFor('v1.first'))
    await postgresAthletesImports(athlete, 'intervals.icu').start(
      new Date('2027-01-12T18:00:00Z')
    )
    await recordActivitiesFrom(
      athlete,
      { provider: 'intervals.icu', account: 'i100001' },
      [
        {
          providerActivityId: 'i1',
          sport: 'running',
          name: 'Morning run',
          startedAt: new Date('2027-01-10T07:00:00Z'),
          durationSeconds: 1800,
          distanceMeters: 6000,
          averageHeartRate: null,
          averagePower: null,
          trainingLoad: 40,
        },
      ]
    )
    return athlete.athleteId
  })
  await connection.asUser('user_second', async (user) =>
    postgresAthletesConnections(await signIn(user)).save(
      connectionFor('v1.second')
    )
  )
})

afterAll(async () => {
  await connection.close()
})

describe('Connections', () => {
  it('are replaced, not doubled, when an Athlete connects again', async () => {
    const found = await connection.asUser('user_first', async (user) => {
      const athlete = await signIn(user)
      await postgresAthletesConnections(athlete).save(connectionFor('v1.again'))
      return postgresAthletesConnections(athlete).find('intervals.icu')
    })

    expect(found?.sealedAccessToken).toBe('v1.again')
  })

  it("are only the athlete's own, from a query that forgets to filter", async () => {
    const answer = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return tx.execute<{ sealed_access_token: string }>(
        sql`select sealed_access_token from providers.connections`
      )
    })

    expect(answer.rows).toEqual([{ sealed_access_token: 'v1.second' }])
  })

  it('cannot be added for another Athlete', async () => {
    const refused = connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      await tx.execute(
        sql`insert into providers.connections (athlete_id, provider, provider_athlete_id, scope, sealed_access_token, connected_at)
            values (${first}, 'intervals.icu', 'i9', 'ACTIVITY:READ', 'v1.x', now())`
      )
    })

    await expect(refused).rejects.toMatchObject({
      cause: { code: INSUFFICIENT_PRIVILEGE },
    })
  })

  it('tell a query across athletes who is connected, never a token', async () => {
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    try {
      await client.query('begin')
      await client.query('set local role trainwise_jobs')
      const { rows } = await client.query(
        'select athlete_id from providers.connections'
      )
      const refused = client.query(
        'select sealed_access_token from providers.connections'
      )

      expect(rows.length).toBeGreaterThan(0)
      await expect(refused).rejects.toMatchObject({
        code: INSUFFICIENT_PRIVILEGE,
      })
    } finally {
      await client.end()
    }
  })
})

describe('Imports', () => {
  it("are only the athlete's own, with their Activities, from a query that forgets to filter", async () => {
    const answer = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return {
        imports: await tx.execute<{ athlete_id: string }>(
          sql`select athlete_id from providers.imports`
        ),
        activities: await tx.execute<{ id: string }>(
          sql`select id from training.activities where provider_activity_id = 'i1'`
        ),
      }
    })

    expect(answer.imports.rows).toEqual([])
    expect(answer.activities.rows).toEqual([])
  })

  it('cannot be moved forward, or deleted, for another Athlete', async () => {
    const changed = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      const updated = await tx.execute<{ athlete_id: string }>(
        sql`update providers.imports set activities = 99 where athlete_id = ${first} returning athlete_id`
      )
      const deleted = await tx.execute<{ athlete_id: string }>(
        sql`delete from providers.imports where athlete_id = ${first} returning athlete_id`
      )
      return [...updated.rows, ...deleted.rows]
    })
    const [kept] = await connection
      .asUser('user_first', async (user) =>
        (await signIn(user)).tx.execute<{ activities: number }>(
          sql`select activities from providers.imports`
        )
      )
      .then((result) => result.rows)

    expect(changed).toEqual([])
    expect(kept).toEqual({ activities: 0 })
  })

  it('are read across athletes only for real ones, and only as far as finding a stalled one needs', async () => {
    const synthetic = await connection.asUser(
      'user_synthetic',
      async (user) => {
        const added = await addSyntheticAthlete(user)
        if (added.outcome === 'real athlete') throw new Error('Not synthetic.')
        return added.bound.athleteId
      }
    )
    await asOwner(
      ownerUrl,
      `insert into providers.imports (athlete_id, provider, connected_at, status) values ($1, 'intervals.icu', now(), 'running')`,
      [synthetic]
    )
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    try {
      await client.query('begin')
      await client.query('set local role trainwise_jobs')
      const { rows } = await client.query(
        'select athlete_id, status, advanced_at from providers.imports'
      )
      await client.query('savepoint before_refusal')
      const refused = client.query('select connected_at from providers.imports')

      expect(rows.map((row) => row.athlete_id)).toEqual([first])
      await expect(refused).rejects.toMatchObject({
        code: INSUFFICIENT_PRIVILEGE,
      })
    } finally {
      await client.end()
    }
  })
})
