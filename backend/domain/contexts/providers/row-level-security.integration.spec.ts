import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

import type { StoredConnection } from './domain/connection'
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
})

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
  first = await connection.asUser('user_first', async (user) => {
    const athlete = await signIn(user)
    await postgresAthletesConnections(athlete).save(connectionFor('v1.first'))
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

  it('cannot be read by a query across athletes', async () => {
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    try {
      await client.query('begin')
      await client.query('set local role trainwise_jobs')
      const refused = client.query(
        'select athlete_id from providers.connections'
      )

      await expect(refused).rejects.toMatchObject({
        code: INSUFFICIENT_PRIVILEGE,
      })
    } finally {
      await client.end()
    }
  })
})
