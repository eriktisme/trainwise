import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { Client, type QueryResultRow } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  hasAccess,
  mirrorThresholds,
  signIn,
  storeEntitlement,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import {
  actForUser,
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

// None of these queries filters by athlete: they are the buggy ones row-level security exists for.
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
let connection: Connection
let jobs: JobsConnection
let first: string
let second: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: [],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
  connection = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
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
  await jobs.close()
})

const THRESHOLDS = {
  restingHeartRate: 50,
  weightKilograms: null,
  sports: [
    {
      sport: 'cycling' as const,
      thresholdPace: null,
      thresholdPower: 250,
      thresholdHeartRate: 160,
      maxHeartRate: 180,
      paceZones: [],
      powerZones: [{ name: 'Endurance', upTo: null }],
      heartRateZones: [],
      setAt: null,
    },
  ],
}

const idsOf = (result: { rows: Record<string, unknown>[] }): unknown[] =>
  result.rows.map((row) => row.id)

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
      return tx.execute<{ id: string }>(
        sql`select id from athletes.athletes where id = ${first}`
      )
    })

    expect(answer.rows).toEqual([])
  })

  it('shows an athlete only their own rows, from a query that forgets to filter', async () => {
    const answers = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return {
        athletes: await tx.execute<{ id: string }>(
          sql`select id from athletes.athletes`
        ),
        profiles: await tx.execute<{ id: string }>(
          sql`select athlete_id as id from athletes.athlete_profiles`
        ),
      }
    })

    expect(idsOf(answers.athletes)).toEqual([second])
    expect(idsOf(answers.profiles)).toEqual([second])
  })

  it("never shows one athlete another's Thresholds, nor lets their mirror write them", async () => {
    await jobs[actForUser]('user_first', (user) =>
      mirrorThresholds(user.forAthlete(first), THRESHOLDS, new Date())
    )

    const seen = await connection.asUser('user_second', async (user) => {
      const scope = await signIn(user)
      return {
        unfiltered: await scope.tx.execute<{ id: string }>(
          sql`select athlete_id as id from athletes.sport_thresholds`
        ),
        theirs: await thresholdsOf({ ...scope, athleteId: first }),
      }
    })
    const written = await jobs[actForUser]('user_second', async (user) => {
      await user.tx.execute(sql`set local role trainwise_mirror`)
      return user.tx.execute<{ athlete_id: string }>(
        sql`update athletes.sport_thresholds set threshold_power = 1 where athlete_id = ${first} returning athlete_id`
      )
    })

    expect(seen.unfiltered.rows).toEqual([])
    expect(seen.theirs).toBeUndefined()
    expect(written.rows).toEqual([])
  })

  it("never shows one athlete another's Entitlement, nor gives them their access", async () => {
    const readAt = new Date()
    await jobs[actForUser]('user_first', (user) =>
      storeEntitlement(
        user.forAthlete(first),
        {
          active: true,
          endsAt: null,
          periodStartsAt: null,
          storePeriodEndsAt: null,
          kind: 'granted',
          productId: null,
          billing: null,
          store: null,
          renews: false,
          onTrial: false,
          sandbox: false,
        },
        readAt
      )
    )

    const accessOf = (user: string) =>
      connection.asUser(user, async (signedIn) => {
        const scope = await signIn(signedIn)
        return {
          theirs: await hasAccess(
            { ...scope, athleteId: first },
            { launchAt: null, betaTesters: 'nobody' }
          ),
          rows: (
            await scope.tx.execute<{ id: string }>(
              sql`select athlete_id as id from athletes.entitlements`
            )
          ).rows.length,
        }
      })

    expect(await accessOf('user_first')).toEqual({ theirs: true, rows: 1 })
    expect(await accessOf('user_second')).toEqual({ theirs: false, rows: 0 })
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
      return tx.execute<{ id: string }>(
        sql`select athlete_id as id from athletes.athlete_profiles where athlete_id = ${first}`
      )
    })

    expect(answer.rows).toEqual([])
  })

  it('holds a query that gives up its role to the same rows', async () => {
    const answers = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      await tx.execute(sql`reset role`)
      const afterReset = await tx.execute<{ id: string }>(
        sql`select athlete_id as id from athletes.athlete_profiles`
      )
      await tx.execute(sql`select set_config('role', 'none', true)`)
      const afterNone = await tx.execute<{ id: string }>(
        sql`select athlete_id as id from athletes.athlete_profiles`
      )
      return { afterReset, afterNone }
    })

    expect(idsOf(answers.afterReset)).toEqual([second])
    expect(idsOf(answers.afterNone)).toEqual([second])
  })

  it('connects as a login that cannot bypass row-level security', async () => {
    const answer = await connection.asUser('user_second', (user) =>
      user.tx.execute<{ rolbypassrls: boolean; rolsuper: boolean }>(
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

const APP_SCHEMAS = `
  select oid from pg_namespace
  where nspname not in ('pg_catalog', 'information_schema')
    and nspname not like 'pg\\_%'
`

// pg_get_expr's rendering of the only expressions a policy may scope by.
const BY_ATHLETE =
  '(athlete_id = ( SELECT athletes.current_athlete_id() AS current_athlete_id))'
const BY_USER =
  "(user_id = NULLIF(current_setting('app.user_id'::text, true), ''::text))"

const asOwner = async (
  query: string,
  values: unknown[] = []
): Promise<QueryResultRow[]> => {
  const client = new Client({ connectionString: ownerUrl })
  await client.connect()
  try {
    return (await client.query(query, values)).rows
  } finally {
    await client.end()
  }
}

// Read from the catalogue, so an object added without row-level security fails even if no test reads it.
describe('everything the Worker can reach', () => {
  it('is a table with row-level security, forced, and every granted command scoped to the athlete', async () => {
    const offenders = await asOwner(
      `
      with reachable as (
        select c.oid, c.oid::regclass::text as name, c.relkind,
          c.relrowsecurity, c.relforcerowsecurity, c.reloptions
        from pg_class c
        where c.relnamespace in (${APP_SCHEMAS})
          and c.relkind in ('r', 'p', 'v', 'm', 'f')
          and (
            has_any_column_privilege('trainwise_worker', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
            or has_table_privilege('trainwise_worker', c.oid, 'DELETE, TRUNCATE, TRIGGER')
          )
      ),
      commands (command, code) as (
        values ('SELECT', 'r'), ('INSERT', 'a'), ('UPDATE', 'w'), ('DELETE', 'd')
      ),
      granted as (
        select r.oid, r.name, k.command, k.code
        from reachable r cross join commands k
        where r.relkind in ('r', 'p')
          and case k.command
            when 'DELETE' then has_table_privilege('trainwise_worker', r.oid, 'DELETE')
            else has_any_column_privilege('trainwise_worker', r.oid, k.command)
          end
      ),
      applying as (
        select g.name, g.command, p.polpermissive,
          pg_get_expr(p.polqual, p.polrelid) as qual,
          pg_get_expr(p.polwithcheck, p.polrelid) as with_check
        from granted g
        join pg_policy p on p.polrelid = g.oid and p.polcmd in (g.code, '*')
        where exists (
          select 1 from unnest(p.polroles) as role
          where role = 0 or pg_has_role('trainwise_worker', role, 'USAGE')
        )
      ),
      scoped as (
        select name, command, polpermissive,
          case when command = 'INSERT' then with_check else qual end as expression,
          case when command = 'UPDATE' then with_check end as update_check
        from applying
      )
      select r.name, 'a rule, which runs as the table owner' as reason
        from reachable r join pg_rewrite w on w.ev_class = r.oid
        where w.rulename <> '_RETURN'
      union all
      select name, 'a view, materialized view or foreign table that is not security_invoker'
        from reachable
        where relkind in ('v', 'm', 'f')
          and not (relkind = 'v' and coalesce(reloptions, '{}') && array['security_invoker=true', 'security_invoker=on'])
      union all
      select name, 'row-level security is off' from reachable
        where relkind in ('r', 'p') and not relrowsecurity
      union all
      select name, 'row-level security is not forced' from reachable
        where relkind in ('r', 'p') and not relforcerowsecurity
      union all
      select name, 'TRUNCATE or TRIGGER, which row-level security does not hold' from reachable
        where relkind in ('r', 'p')
          and has_table_privilege('trainwise_worker', oid, 'TRUNCATE, TRIGGER')
      union all
      select g.name, 'no policy for ' || g.command from granted g
        where not exists (
          select 1 from scoped s
          where s.name = g.name and s.command = g.command and s.polpermissive
        )
      union all
      select name, command || ' policy scoped by ' || coalesce(expression, 'nothing')
        from scoped
        where polpermissive
          and (
            not (
              coalesce(expression, '') = $1
              or (name in ('athletes.athletes', 'athletes.erased_users') and coalesce(expression, '') = $2)
            )
            or coalesce(update_check, expression) is distinct from expression
          )
      `,
      [BY_ATHLETE, BY_USER]
    )

    expect(offenders).toEqual([])
  })

  it('names athlete_id in a policy wherever a table carries it', async () => {
    const offenders = await asOwner(`
      select c.oid::regclass::text as table
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      where a.attname = 'athlete_id' and not a.attisdropped
        and c.relkind in ('r', 'p')
        and c.relnamespace in (${APP_SCHEMAS})
        and not exists (
          select 1 from pg_policy p
          where p.polrelid = c.oid
            and coalesce(pg_get_expr(p.polqual, p.polrelid), '')
              || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
              ~ '\\mathlete_id\\M'
        )
    `)

    expect(offenders).toEqual([])
  })

  it('offers no SECURITY DEFINER function but current_athlete_id()', async () => {
    const offenders = await asOwner(`
      select p.oid::regprocedure::text as function
      from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and p.prosecdef
        and has_function_privilege('trainwise_worker', p.oid, 'EXECUTE')
        and p.oid <> 'athletes.current_athlete_id()'::regprocedure
    `)

    expect(offenders).toEqual([])
  })

  it('keeps athletes.current_athlete_id() as 0003_athletes_access.sql made it', async () => {
    const [definition] = await asOwner(`
      select trim(regexp_replace(p.prosrc, '\\s+', ' ', 'g')) as body,
        p.proconfig as config, p.prosecdef as security_definer,
        p.provolatile as volatility,
        p.proowner = c.relowner as owned_by_table_owner
      from pg_proc p, pg_class c
      where p.oid = 'athletes.current_athlete_id()'::regprocedure
        and c.oid = 'athletes.athletes'::regclass
    `)

    expect(definition).toEqual({
      body: "SELECT id FROM athletes.athletes WHERE user_id = nullif(current_setting('app.user_id', true), '')",
      config: ['search_path=pg_catalog, pg_temp'],
      security_definer: true,
      volatility: 's',
      owned_by_table_owner: true,
    })
  })
})

// pg_get_expr's rendering of the only expressions a trainwise_jobs policy may scope by.
const REAL_ATHLETE =
  '(athlete_id IN ( SELECT athletes.real_athlete_ids() AS real_athlete_ids))'
const NOT_SYNTHETIC = '(NOT synthetic)'

// Every query across athletes runs as trainwise_jobs, held to the same catalogue checks as the Worker.
describe('everything a query across athletes can reach', () => {
  it('is a table it may only read, with row-level security, forced, and every policy leaving Synthetic Athletes out', async () => {
    const offenders = await asOwner(
      `
      with reachable as (
        select c.oid, c.oid::regclass::text as name, c.relkind,
          c.relrowsecurity, c.relforcerowsecurity, c.reloptions
        from pg_class c
        where c.relnamespace in (${APP_SCHEMAS})
          and c.relkind in ('r', 'p', 'v', 'm', 'f')
          and (
            has_any_column_privilege('trainwise_jobs', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
            or has_table_privilege('trainwise_jobs', c.oid, 'DELETE, TRUNCATE, TRIGGER')
          )
      ),
      applying as (
        select r.name, p.polpermissive, pg_get_expr(p.polqual, p.polrelid) as qual
        from reachable r
        join pg_policy p on p.polrelid = r.oid and p.polcmd in ('r', '*')
        where exists (
          select 1 from unnest(p.polroles) as role
          where role = 0 or pg_has_role('trainwise_jobs', role, 'USAGE')
        )
      )
      select r.name, 'a rule, which runs as the table owner' as reason
        from reachable r join pg_rewrite w on w.ev_class = r.oid
        where w.rulename <> '_RETURN'
      union all
      select name, 'a view, materialized view or foreign table that is not security_invoker'
        from reachable
        where relkind in ('v', 'm', 'f')
          and not (relkind = 'v' and coalesce(reloptions, '{}') && array['security_invoker=true', 'security_invoker=on'])
      union all
      select name, 'row-level security is off or not forced' from reachable
        where relkind in ('r', 'p') and not (relrowsecurity and relforcerowsecurity)
      union all
      select name, 'more than SELECT' from reachable
        where has_any_column_privilege('trainwise_jobs', oid, 'INSERT, UPDATE, REFERENCES')
          or has_table_privilege('trainwise_jobs', oid, 'DELETE, TRUNCATE, TRIGGER')
      union all
      select name, 'no policy for SELECT' from reachable r
        where relkind in ('r', 'p')
          and not exists (select 1 from applying a where a.name = r.name and a.polpermissive)
      union all
      select name, 'SELECT policy scoped by ' || coalesce(qual, 'nothing')
        from applying
        where polpermissive
          and not (
            coalesce(qual, '') = $1
            or (name = 'athletes.athletes' and coalesce(qual, '') = $2)
          )
      `,
      [REAL_ATHLETE, NOT_SYNTHETIC]
    )

    expect(offenders).toEqual([])
  })

  it('holds no role but its own, and can call no SECURITY DEFINER function', async () => {
    const offenders = await asOwner(`
      select m.roleid::regrole::text as offender
      from pg_auth_members m
      where m.member = 'trainwise_jobs'::regrole
      union all
      select p.oid::regprocedure::text
      from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and p.prosecdef
        and has_function_privilege('trainwise_jobs', p.oid, 'EXECUTE')
    `)

    expect(offenders).toEqual([])
  })

  it('keeps athletes.real_athlete_ids() as 0006_synthetic_athletes_access.sql made it', async () => {
    const [definition] = await asOwner(`
      select trim(regexp_replace(p.prosrc, '\\s+', ' ', 'g')) as body,
        p.proconfig as config, p.prosecdef as security_definer,
        p.provolatile as volatility, p.proretset as returns_set,
        p.prorettype::regtype::text as returns,
        p.proowner = c.relowner as owned_by_table_owner
      from pg_proc p, pg_class c
      where p.oid = 'athletes.real_athlete_ids()'::regprocedure
        and c.oid = 'athletes.athletes'::regclass
    `)

    expect(definition).toEqual({
      body: 'SELECT id FROM athletes.athletes WHERE NOT synthetic',
      config: null,
      security_definer: false,
      volatility: 's',
      returns_set: true,
      returns: 'uuid',
      owned_by_table_owner: true,
    })
  })
})
