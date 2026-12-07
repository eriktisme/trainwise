import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { Client, type QueryResultRow } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

/*
 * Row-level security is the wall behind the code, so these queries are the
 * buggy ones it exists for: none filters by athlete. They run through the
 * code the API Worker runs, `connect` and `asUser`, logged in as the Worker
 * is locally, as trainwise_worker.
 */
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
let connection: Connection
let first: string
let second: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', { without: ['api'] })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
  connection = await connect(database.workerUrl)
  first = await connection.asUser(
    'user_first',
    async (user) => (await signIn(user)).athleteId
  )
  second = await connection.asUser(
    'user_second',
    async (user) => (await signIn(user)).athleteId
  )
})

afterAll(async () => {
  await connection.close()
})

const idsOf = (result: { rows: Record<string, unknown>[] }): unknown[] =>
  result.rows.map((row) => row.id)

/* The Postgres error code a failed query was refused with. */
const refusal = (query: Promise<unknown>): Promise<unknown> =>
  query.then(
    () => 'not refused',
    (error: unknown) =>
      Reflect.get(
        error instanceof Error && error.cause instanceof Error
          ? error.cause
          : (error as object),
        'code'
      )
  )

const INSUFFICIENT_PRIVILEGE = '42501'

describe('row-level security', () => {
  it('answers a second athlete asking for the first one with not found', async () => {
    const answer = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return tx.execute(
        sql`select id from athletes.athletes where id = ${first}`
      )
    })

    expect(answer.rows).toEqual([])
  })

  it('shows an athlete only their own rows, from a query that forgets to filter', async () => {
    const answers = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return {
        athletes: await tx.execute(sql`select id from athletes.athletes`),
        profiles: await tx.execute(
          sql`select athlete_id as id from athletes.athlete_profiles`
        ),
      }
    })

    expect(idsOf(answers.athletes)).toEqual([second])
    expect(idsOf(answers.profiles)).toEqual([second])
  })

  it('refuses a second athlete adding an Athlete for another User', async () => {
    const code = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return refusal(
        tx.execute(
          sql`insert into athletes.athletes (id, user_id, created_at) values (${uuidv7()}, 'user_future', now())`
        )
      )
    })

    expect(code).toBe(INSUFFICIENT_PRIVILEGE)
  })

  it('refuses an athlete moving their Athlete to another User', async () => {
    const code = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return refusal(
        tx.execute(
          sql`update athletes.athletes set user_id = 'user_future' where id = ${second}`
        )
      )
    })

    expect(code).toBe(INSUFFICIENT_PRIVILEGE)
  })

  it("ignores an Athlete the code names that is not the User's", async () => {
    const answer = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      await tx.execute(sql`select set_config('app.athlete_id', ${first}, true)`)
      return tx.execute(
        sql`select athlete_id as id from athletes.athlete_profiles where athlete_id = ${first}`
      )
    })

    expect(answer.rows).toEqual([])
  })

  it('holds a query that gives up its role to the same rows', async () => {
    const answers = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      await tx.execute(sql`reset role`)
      const afterReset = await tx.execute(
        sql`select athlete_id as id from athletes.athlete_profiles`
      )
      await tx.execute(sql`select set_config('role', 'none', true)`)
      const afterNone = await tx.execute(
        sql`select athlete_id as id from athletes.athlete_profiles`
      )
      return { afterReset, afterNone }
    })

    expect(idsOf(answers.afterReset)).toEqual([second])
    expect(idsOf(answers.afterNone)).toEqual([second])
  })

  it('connects as a login that cannot bypass row-level security', async () => {
    const answer = await connection.asUser('user_second', (user) =>
      user.tx.execute(
        sql`select rolbypassrls, rolsuper from pg_roles where rolname = session_user`
      )
    )

    expect(answer.rows).toEqual([{ rolbypassrls: false, rolsuper: false }])
  })

  it('refuses a transaction, or a query made in it, used after it ends', async () => {
    const { kept, leaked } = await connection.asUser(
      'user_first',
      async (user) => {
        const scope = await signIn(user)
        return {
          kept: scope,
          leaked: scope.tx.execute(sql`select 1`),
        }
      }
    )

    expect(() => kept.tx.select()).toThrow('used after it had ended')
    await expect(leaked).rejects.toThrow('used after it had ended')
  })

  it("shows the Worker's login no User and no rows once a transaction ends", async () => {
    const client = new Client({ connectionString: workerUrl })
    await client.connect()
    try {
      await client.query('begin')
      await client.query("select set_config('app.user_id', 'user_first', true)")
      await client.query('commit')

      const after = await client.query(
        "select current_user as role, current_setting('app.user_id', true) as user_id, (select count(*) from athletes.athlete_profiles)::int as profiles"
      )

      expect(after.rows).toEqual([
        { role: 'trainwise_worker', user_id: '', profiles: 0 },
      ])
    } finally {
      await client.end()
    }
  })

  it('refuses a second transaction on a connection while one runs', async () => {
    let finish = () => {}
    let started = () => {}
    const working = new Promise<void>((resolve) => (started = resolve))
    const running = connection.asUser(
      'user_first',
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
          started()
        })
    )
    await working

    const refused = connection.asUser('user_second', async () => 'ran')

    await expect(refused).rejects.toThrow('one transaction at a time')
    finish()
    await running
  })
})

/*
 * The policies above only protect a table that has them. These read the
 * catalogue as the owner, so a table added without them fails here, whether
 * or not any test reads it.
 */
describe('every table the API can reach', () => {
  const asOwner = async (
    query: string
  ): Promise<{ rows: QueryResultRow[] }> => {
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    try {
      return await client.query(query)
    } finally {
      await client.end()
    }
  }

  it('has row-level security, forced, with a policy for the API', async () => {
    const { rows } = await asOwner(`
      select c.oid::regclass::text as table,
        c.relrowsecurity as enabled,
        c.relforcerowsecurity as forced,
        exists (
          select 1 from pg_policy p
          where p.polrelid = c.oid
            and ('trainwise_api'::regrole = any (p.polroles) or 0 = any (p.polroles))
        ) as policed
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p')
        and n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg\\_%'
        and (
          has_table_privilege('trainwise_api', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          or has_any_column_privilege('trainwise_api', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
        )
    `)

    expect(rows.length).toBeGreaterThan(0)
    expect(
      rows.filter((row) => !(row.enabled && row.forced && row.policed))
    ).toEqual([])
  })

  it('names athlete_id in a policy wherever a table carries it', async () => {
    const { rows } = await asOwner(`
      select c.oid::regclass::text as table
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      where a.attname = 'athlete_id' and not a.attisdropped
        and c.relkind in ('r', 'p')
        and n.nspname not in ('pg_catalog', 'information_schema')
        and not exists (
          select 1 from pg_policy p
          where p.polrelid = c.oid
            -- A whole word, so current_athlete_id() alone does not count.
            and coalesce(pg_get_expr(p.polqual, p.polrelid), '')
              || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
              ~ '\\mathlete_id\\M'
        )
    `)

    expect(rows).toEqual([])
  })
})
