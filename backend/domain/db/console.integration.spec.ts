import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { Client } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete, signIn } from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type ConsoleConnection,
  type Transaction,
} from '@/domain/db/connection'
import { consoleBinding } from '@/tests/console'
import { migratedDatabase } from '@/tests/database'
import { asOwner, waitForRows } from '@/tests/jobs'

// None of these queries filters by Athlete: they are the buggy ones the console's role exists for.
let ownerUrl: string
let consoleUrl: string
let api: Connection
let support: ConsoleConnection
let binding: Awaited<ReturnType<typeof consoleBinding>>
let first: string
let second: string

const newAthlete = (userId: string): Promise<string> =>
  api.asUser(userId, async (user) => (await signIn(user)).athleteId)

const plant = async (athleteId: string): Promise<void> => {
  for (const [table, columns, values] of [
    [
      'planning.goal_events',
      'id, athlete_id, name, date, sport, distance_meters, priority',
      `'${uuidv7()}', '${athleteId}', 'Marathon', '2027-04-25', 'running', 42195, 'A'`,
    ],
    [
      'training.activities',
      'id, athlete_id, sport, name, started_at, duration_seconds, training_load',
      `'${uuidv7()}', '${athleteId}', 'running', 'Sore knee', now(), 1800, 30`,
    ],
    [
      'providers.connections',
      'athlete_id, provider, provider_athlete_id, scope, sealed_access_token, connected_at',
      `'${athleteId}', 'intervals.icu', 'i1', 'ACTIVITY:READ', 'v1.x', now()`,
    ],
  ])
    await asOwner(
      ownerUrl,
      `insert into ${table} (${columns}) values (${values})`
    )
}

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  consoleUrl = database.consoleUrl
  api = await connect(database.workerUrl)
  support = await connect(consoleUrl, { login: 'console' })
  binding = await consoleBinding()
  first = await newAthlete('user_first')
  second = await newAthlete('user_second')
  await plant(first)
  await plant(second)
})

afterAll(async () => {
  await binding.dispose()
  await api.close()
  await support.close()
})

/** Every Athlete whose rows an unfiltered query of any table the role may read brings back, by table. */
const athletesSeen = async (
  tx: Transaction
): Promise<Record<string, string[]>> => {
  const { rows: tables } = await tx.execute<{ table: string }>(sql`
    select distinct table_schema || '.' || table_name as table
    from information_schema.column_privileges
    where grantee = 'trainwise_console'
    order by 1
  `)
  const seen: Record<string, string[]> = {}
  for (const { table } of tables) {
    const id = table === 'athletes.athletes' ? 'id' : 'athlete_id'
    const { rows } = await tx.execute<{ id: string }>(
      sql.raw(`select distinct ${id} as id from ${table}`)
    )
    if (rows.length > 0) seen[table] = rows.map((row) => row.id)
  }
  return seen
}

const onlyFor = (athleteId: string) => ({
  'athletes.athlete_profiles': [athleteId],
  'athletes.athletes': [athleteId],
  'planning.goal_events': [athleteId],
  'providers.connections': [athleteId],
  'training.activities': [athleteId],
})

describe('the console looking at an Athlete', () => {
  it('gets only their rows from every table, from queries that forget to filter', async () => {
    const seen = await support.lookAt({ athleteId: second }, ({ tx }) =>
      athletesSeen(tx)
    )

    expect(seen).toEqual(onlyFor(second))
  })

  it('gets the same when their User is named', async () => {
    const seen = await support.lookAt({ userId: 'user_first' }, ({ tx }) =>
      athletesSeen(tx)
    )

    expect(seen).toEqual(onlyFor(first))
  })

  it('finds a Synthetic Athlete, and no one for an ID or User with none', async () => {
    const synthetic = await api.asUser('user_synthetic', async (user) => {
      const added = await addSyntheticAthlete(user)
      if (added.outcome === 'real athlete') throw new Error('Not synthetic.')
      return added.bound.athleteId
    })
    const look = (who: Parameters<ConsoleConnection['lookAt']>[0]) =>
      support.lookAt(who, async ({ athleteId }) => athleteId)

    expect(await look({ athleteId: synthetic })).toBe(synthetic)
    expect(await look({ athleteId: uuidv7() })).toBeUndefined()
    expect(await look({ userId: 'user_none' })).toBeUndefined()
    expect(await look({ userId: '' })).toBeUndefined()
  })

  // Otherwise an audit line written while looking could name an Athlete just erased.
  it('waits for an erasure under way, then finds no one', async () => {
    const erased = await newAthlete('user_erased')
    const erasing = new Client({ connectionString: ownerUrl })
    await erasing.connect()
    try {
      await erasing.query('begin')
      await erasing.query(
        "select pg_advisory_xact_lock(hashtextextended('user_erased', 0))"
      )
      const looked = support.lookAt({ athleteId: erased }, async () => 'found')
      await waitForRows(
        ownerUrl,
        `select 1 from pg_locks where locktype = 'advisory' and not granted`,
        (rows) => rows.length > 0
      )
      await erasing.query(
        `delete from athletes.athlete_profiles where athlete_id = '${erased}'`
      )
      await erasing.query(
        `delete from athletes.athletes where id = '${erased}'`
      )
      await erasing.query('commit')

      expect(await looked).toBeUndefined()
    } finally {
      await erasing.end()
    }
  })
})

describe('the console naming no Athlete', () => {
  it('reads every Athlete table empty', async () => {
    expect(await support.withoutAthlete(athletesSeen)).toEqual({})
  })

  it('reads them empty even on a connection a name was left on', async () => {
    await support.withoutAthlete((tx) =>
      tx.execute(
        sql`select set_config('app.console_athlete_id', ${first}, false), set_config('app.console_user_id', 'user_first', false)`
      )
    )

    expect(await support.withoutAthlete(athletesSeen)).toEqual({})
    expect(
      await support.lookAt({ athleteId: second }, ({ tx }) => athletesSeen(tx))
    ).toEqual(onlyFor(second))
  })
})

describe('the console refused', () => {
  const codeOf = async (statement: string): Promise<unknown> => {
    const client = new Client({ connectionString: consoleUrl })
    await client.connect()
    try {
      await client.query(
        "select set_config('app.console_athlete_id', $1, false)",
        [first]
      )
      return await client.query(statement).then(
        () => 'not refused',
        (error: unknown) => Reflect.get(error as object, 'code')
      )
    } finally {
      await client.end()
    }
  }

  it.each([
    'select 1 from wellness.measures',
    'select 1 from wellness.readiness',
    'select 1 from wellness.check_ins',
    'select 1 from athletes.interruptions',
    'select 1 from planning.pain_reports',
    'select 1 from coaching.turns',
    'select 1 from athletes.export_tokens',
    'select reasons from planning.proposals',
    'select plan from planning.season_plan_versions',
    'select average_heart_rate from training.activities',
    'select name from training.activities',
    'select weight_kilograms from athletes.athlete_profiles',
    'select sealed_access_token from providers.connections',
    'delete from planning.goal_events',
    "update planning.goal_events set name = 'Changed'",
    'set role trainwise_api',
    'set role trainwise_jobs',
  ])('%s', async (statement) => {
    expect(await codeOf(statement)).toBe('42501')
  })
})

describe("the console API's binding", () => {
  it('answers with the Athlete, and null for an ID that is no one’s or no ID', async () => {
    const operator = 'operator@example.com'

    expect(await binding.backend.athlete(operator, first)).toEqual({
      id: first,
      signedUpAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      synthetic: false,
    })
    expect(await binding.backend.athlete(operator, uuidv7())).toBeNull()
    expect(await binding.backend.athlete(operator, 'user_first')).toBeNull()
  })
})
