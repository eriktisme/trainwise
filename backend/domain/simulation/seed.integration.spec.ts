import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Client, type QueryResultRow } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { currentAthlete, signIn } from '@/domain/contexts/athletes'
import { activitiesOf, recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

import { syntheticAthlete } from './roster'
import { seasonFor, seedSyntheticAthletes, syntheticUsers } from './seed'
import { simulateSeason } from './season'

const SEED = 'spec'
const ENDS_ON = new Date('2027-01-14T15:00:00Z')
const TWO_EVENT = syntheticAthlete('two-event')

let environment: TestEnvironment
let ownerUrl: string
let connection: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
})

afterAll(async () => {
  await connection.close()
})

const seed = (users = syntheticUsers('two-event=user_test_account')) =>
  seedSyntheticAthletes(connection, users, { seed: SEED, endsOn: ENDS_ON })

describe('seeding the Synthetic Athletes', () => {
  it('gives a test account a Synthetic Athlete with a full season, and changes nothing the second time', async () => {
    const first = await seed()
    const second = await seed()

    const { athlete, activities } = await connection.asUser(
      'user_test_account',
      async (user) => {
        const scope = await signIn(user)
        return {
          athlete: await currentAthlete(scope),
          activities: await activitiesOf(scope),
        }
      }
    )
    expect(first['two-event']).toBe('added')
    expect(second['two-event']).toBe('already synthetic')
    expect(athlete.synthetic).toBe(true)
    expect(activities.map((activity) => activity.id)).toEqual(
      seasonFor(TWO_EVENT, 'user_test_account', {
        seed: SEED,
        endsOn: ENDS_ON,
      }).map((activity) => activity.id)
    )
  })

  it('gives a test account named after the defaults were seeded a full season of its own', async () => {
    await seed(syntheticUsers(undefined))

    await seed(syntheticUsers('time-crunched=user_named_later'))

    const activities = await connection.asUser(
      'user_named_later',
      async (user) => activitiesOf(await signIn(user))
    )
    expect(activities.map((activity) => activity.id)).toEqual(
      seasonFor(syntheticAthlete('time-crunched'), 'user_named_later', {
        seed: SEED,
        endsOn: ENDS_ON,
      }).map((activity) => activity.id)
    )
  })

  it('leaves a User who already has a real Athlete real, and adds nothing to their training', async () => {
    await connection.asUser('user_real_person', async (user) => {
      await signIn(user)
    })

    const outcomes = await seed(syntheticUsers('novice=user_real_person'))

    const { athlete, activities } = await connection.asUser(
      'user_real_person',
      async (user) => {
        const scope = await signIn(user)
        return {
          athlete: await currentAthlete(scope),
          activities: await activitiesOf(scope),
        }
      }
    )
    expect(outcomes.novice).toBe('real athlete')
    expect(athlete.synthetic).toBe(false)
    expect(activities).toEqual([])
  })
})

describe('a query across athletes', () => {
  /* Runs as trainwise_jobs, the role every query across athletes holds. */
  const acrossAthletes = async (query: string): Promise<QueryResultRow[]> => {
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    try {
      await client.query('begin')
      await client.query('set local role trainwise_jobs')
      const { rows } = await client.query(query)
      await client.query('commit')
      return rows
    } finally {
      await client.end()
    }
  }

  it('sees every real Athlete and their Activities, and no Synthetic Athlete', async () => {
    await seed()
    const real = await connection.asUser(
      'user_racing_for_real',
      async (user) => {
        const athlete = await signIn(user)
        await recordActivities(
          athlete,
          simulateSeason(TWO_EVENT, { seed: 'real', endsOn: ENDS_ON, weeks: 1 })
        )
        return athlete.athleteId
      }
    )

    const athletes = await acrossAthletes('select id from athletes.athletes')
    const activities = await acrossAthletes(
      'select distinct athlete_id as id from training.activities'
    )

    expect(athletes).toContainEqual({ id: real })
    expect(activities).toEqual([{ id: real }])
    const synthetic = await acrossAthletes(
      'select count(*)::int as count from athletes.athletes where synthetic'
    )
    expect(synthetic).toEqual([{ count: 0 }])
  })
})
