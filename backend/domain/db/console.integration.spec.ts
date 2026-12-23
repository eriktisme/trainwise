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
import { serviceBinding } from '@/tests/service-binding'
import { migratedDatabase } from '@/tests/database'
import { asOwner, waitForRows } from '@/tests/jobs'

// None of these queries filters by Athlete: they are the buggy ones the console's role exists for.
let ownerUrl: string
let consoleUrl: string
let api: Connection
let support: ConsoleConnection
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>
let first: string
let second: string

const newAthlete = (userId: string): Promise<string> =>
  api.asUser(userId, async (user) => (await signIn(user)).athleteId)

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: ['console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  consoleUrl = database.consoleUrl
  api = await connect(database.workerUrl)
  support = await connect(consoleUrl, { login: 'console' })
  binding = await serviceBinding('Console')
  first = await newAthlete('user_first')
  second = await newAthlete('user_second')
})

afterAll(async () => {
  await binding.dispose()
  await api.close()
  await support.close()
})

const athletesSeen = async (tx: Transaction): Promise<string[]> => {
  const { rows } = await tx.execute<{ id: string }>(
    sql`select id from athletes.athletes`
  )
  return rows.map(({ id }) => id)
}

const athleteNamed = async ({
  tx,
}: {
  readonly tx: Transaction
}): Promise<string | undefined> => {
  const { rows } = await tx.execute<{ name: string }>(
    sql`select current_setting('app.console_athlete_id', true) as name`
  )
  return rows[0]?.name
}

describe('the console looking at an Athlete', () => {
  it('gets only their row, from a query that forgets to filter', async () => {
    const seen = await support.lookAt({ athleteId: second }, async ({ tx }) => {
      const named = await athletesSeen(tx)
      await tx.execute(
        sql`select set_config('app.console_user_id', 'user_first', true)`
      )
      return { named, withAnotherUserNamed: await athletesSeen(tx) }
    })

    expect(seen).toEqual({ named: [second], withAnotherUserNamed: [second] })
  })

  it('gets the same when their User is named', async () => {
    const seen = await support.lookAt({ userId: 'user_first' }, ({ tx }) =>
      athletesSeen(tx)
    )

    expect(seen).toEqual([first])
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
  it('reads no Athlete', async () => {
    expect(await support.withoutAthlete(athletesSeen)).toEqual([])
  })

  it('finds no name left on the session once a look has ended', async () => {
    await support.lookAt({ athleteId: first }, athleteNamed)

    const left = await support.withoutAthlete(async (tx) => {
      // Undoes the blanking withoutAthlete began with, leaving what the look left on the session.
      await tx.execute(sql`rollback`)
      return athleteNamed({ tx })
    })

    expect(left).toBe('')
  })

  it('reads none even on a connection a name was left on', async () => {
    await support.withoutAthlete((tx) =>
      tx.execute(
        sql`select set_config('app.console_athlete_id', ${first}, false), set_config('app.console_user_id', 'user_first', false)`
      )
    )

    expect(await support.withoutAthlete(athletesSeen)).toEqual([])
    expect(
      await support.lookAt({ athleteId: second }, ({ tx }) => athletesSeen(tx))
    ).toEqual([second])
  })
})

describe('the console refused', () => {
  const codesOf = async (
    statements: readonly string[]
  ): Promise<Record<string, unknown>> => {
    const client = new Client({ connectionString: consoleUrl })
    await client.connect()
    try {
      await client.query(
        "select set_config('app.console_athlete_id', $1, false)",
        [first]
      )
      const codes: Record<string, unknown> = {}
      for (const statement of statements)
        codes[statement] = await client.query(statement).then(
          () => 'not refused',
          (error: unknown) => Reflect.get(error as object, 'code')
        )
      return codes
    } finally {
      await client.end()
    }
  }
  const allRefused = (statements: readonly string[]) =>
    Object.fromEntries(statements.map((statement) => [statement, '42501']))

  // From the catalogue, so a table added later is refused too until a guard names it.
  it('every other table about an Athlete but the audit log and what a page reads, health data included', async () => {
    const tables = await asOwner(
      ownerUrl,
      `select attrelid::regclass::text as table from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       where a.attname = 'athlete_id' and c.relkind in ('r', 'p')
         -- Read by single columns, which roles.integration.spec.ts lists.
         and not has_any_column_privilege('trainwise_console', c.oid, 'SELECT')`
    )
    const reads = tables.map(({ table }) => `select 1 from ${table}`)

    expect(reads).toEqual(
      expect.arrayContaining([
        'select 1 from wellness.readiness',
        'select 1 from wellness.check_ins',
        'select 1 from athletes.interruptions',
        'select 1 from planning.pain_reports',
        'select 1 from coaching.insights',
      ])
    )
    expect(await codesOf(reads)).toEqual(allRefused(reads))
  })

  it('what a plan holds, what a Proposal changes and why, and the words of the Athlete, on tables it reads in part', async () => {
    const reads = [
      'select plan from planning.season_plan_versions',
      'select engine_input from planning.season_plan_versions',
      'select engine_input from planning.proposals',
      'select changes from planning.proposals',
      'select reasons from planning.proposals',
      'select name from planning.goal_events',
      'select name from training.activities',
    ]

    expect(await codesOf(reads)).toEqual(allRefused(reads))
  })

  it('every write, and every other role', async () => {
    const statements = [
      'delete from athletes.athletes',
      'update athletes.athletes set synthetic = true',
      `insert into athletes.athletes (id, user_id, created_at) values ('${uuidv7()}', 'user_made', now())`,
      'set role trainwise_api',
      'set role trainwise_jobs',
    ]

    expect(await codesOf(statements)).toEqual(allRefused(statements))
  })
})

describe("the console API's binding", () => {
  it('answers with the Athlete, and null for an ID that is no one’s or no ID', async () => {
    const operator = 'operator@example.com'
    const why = { reason: 'incident' } as const

    expect(
      (await binding.backend.athlete(operator, why, first))?.athlete
    ).toEqual({
      id: first,
      signedUpAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      synthetic: false,
    })
    expect(await binding.backend.athlete(operator, why, uuidv7())).toBeNull()
    expect(
      await binding.backend.athlete(operator, why, 'user_first')
    ).toBeNull()
  })

  it('says only that it failed, never what the database said', async () => {
    await asOwner(
      ownerUrl,
      'revoke usage on schema athletes from trainwise_console'
    )
    try {
      // In a function, since the local binding throws a failed call rather than rejecting it.
      const failing = async () =>
        binding.backend.athlete(
          'operator@example.com',
          { reason: 'incident' },
          first
        )

      await expect(failing()).rejects.toThrow(
        /^ConsoleFault: The console API could not answer athlete\.$/
      )
    } finally {
      await asOwner(
        ownerUrl,
        'grant usage on schema athletes to trainwise_console'
      )
    }
  })
})
