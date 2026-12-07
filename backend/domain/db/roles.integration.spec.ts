import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

/*
 * Read from the catalogue as the owner. Each role the code runs as has its own
 * guard; these fail when a role, login, membership, grant or table appears
 * that no guard has been written for.
 */
let ownerUrl: string

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs'],
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const APP_SCHEMAS = `
  select oid from pg_namespace
  where nspname not in ('pg_catalog', 'information_schema')
    and nspname not like 'pg\\_%'
`

const query = (sql: string) => asOwner(ownerUrl, sql)

describe('the roles', () => {
  it('are the ones a guard covers, each login unable to bypass row-level security', async () => {
    const roles = await query(`
      select rolname as role, rolcanlogin as login, rolbypassrls as bypass,
        rolinherit as inherit
      from pg_roles
      where not rolsuper and rolname not like 'pg\\_%'
      order by rolname
    `)

    expect(roles).toEqual([
      { role: 'trainwise_api', login: false, bypass: false, inherit: true },
      { role: 'trainwise_jobs', login: false, bypass: false, inherit: true },
      {
        role: 'trainwise_jobs_worker',
        login: true,
        bypass: false,
        inherit: false,
      },
      { role: 'trainwise_relay', login: false, bypass: false, inherit: true },
      { role: 'trainwise_worker', login: true, bypass: false, inherit: true },
    ])
  })

  it('hold each other only as the two Workers need', async () => {
    const memberships = await query(`
      select m.member::regrole::text as member, m.roleid::regrole::text as role,
        m.inherit_option as inherit, m.set_option as set, m.admin_option as admin
      from pg_auth_members m
      join pg_roles r on r.oid = m.member
      where not r.rolsuper and r.rolname not like 'pg\\_%'
      order by 1, 2
    `)

    expect(memberships).toEqual([
      {
        member: 'trainwise_jobs_worker',
        role: 'trainwise_relay',
        inherit: false,
        set: true,
        admin: false,
      },
      {
        member: 'trainwise_worker',
        role: 'trainwise_api',
        inherit: true,
        set: true,
        admin: false,
      },
    ])
  })
})

describe('every table', () => {
  it('has row-level security, forced, even before any role is granted it', async () => {
    const offenders = await query(`
      select oid::regclass::text as table from pg_class
      where relnamespace in (${APP_SCHEMAS}) and relkind in ('r', 'p')
        -- drizzle-kit's record of applied migrations, which only the owner touches.
        and relnamespace <> 'drizzle'::regnamespace
        and not (relrowsecurity and relforcerowsecurity)
    `)

    expect(offenders).toEqual([])
  })

  it('is granted to no one but the roles a guard covers, and never to PUBLIC', async () => {
    const offenders = await query(`
      select distinct coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') as grantee
      from pg_class c, aclexplode(c.relacl) a
      where c.relnamespace in (${APP_SCHEMAS})
        and a.grantee <> c.relowner
        and coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC')
          not in ('trainwise_api', 'trainwise_jobs', 'trainwise_relay')
    `)

    expect(offenders).toEqual([])
  })
})

describe('the relay', () => {
  it('holds only what relaying, handling and forgetting messages need', async () => {
    const privileges = await query(`
      with tables as (
        select c.oid, c.oid::regclass::text as name from pg_class c
        where c.relnamespace in (${APP_SCHEMAS}) and c.relkind in ('r', 'p', 'v', 'm', 'f')
      ),
      columns as (
        select t.name, p.privilege,
          count(*) filter (where has_column_privilege('trainwise_relay', t.oid, a.attnum, p.privilege)) as granted,
          count(*) as total,
          string_agg(a.attname, ', ' order by a.attname)
            filter (where has_column_privilege('trainwise_relay', t.oid, a.attnum, p.privilege)) as names
        from tables t
        join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
        cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) as p (privilege)
        group by t.name, p.privilege
      )
      select name as table, privilege,
        case when granted = total then 'every column' else names end as columns
      from columns where granted > 0
      union all
      select t.name, p.privilege, 'every column'
      from tables t
      cross join (values ('DELETE'), ('TRUNCATE'), ('TRIGGER')) as p (privilege)
      where has_table_privilege('trainwise_relay', t.oid, p.privilege)
      order by 1, 2
    `)

    expect(privileges).toEqual([
      {
        table: 'outbox.handled_messages',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'outbox.handled_messages',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'outbox.handled_messages',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'outbox.handled_messages',
        privilege: 'UPDATE',
        columns: 'duplicates',
      },
      {
        table: 'outbox.messages',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'outbox.messages',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'outbox.messages',
        privilege: 'UPDATE',
        columns: 'dead_at, relayed_at',
      },
    ])
  })

  it('can call no function in the app schemas, and holds no other role', async () => {
    const offenders = await query(`
      select p.oid::regprocedure::text as offender from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and has_function_privilege('trainwise_relay', p.oid, 'EXECUTE')
      union all
      select roleid::regrole::text from pg_auth_members
      where member = 'trainwise_relay'::regrole
    `)

    expect(offenders).toEqual([])
  })
})
