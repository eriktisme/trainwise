import { randomUUID } from 'node:crypto'

import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'

import { consoleCopier } from '@/domain/console'
import { connect } from '@/domain/db/connection'
import { supportCopier } from '@/domain/support'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

/*
 * Read from the catalogue as the owner. Each role the code runs as has its own
 * guard; these fail when a role, login, membership, grant or table appears
 * that no guard has been written for.
 */
let ownerUrl: string
let consoleTicketsUrl: string
let workerUrl: string

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  ;({ ownerUrl, consoleTicketsUrl, workerUrl } =
    await migratedDatabase(environment))
})

const APP_SCHEMAS = `
  select oid from pg_namespace
  where nspname not in ('pg_catalog', 'information_schema')
    and nspname not like 'pg\\_%'
`

const query = (text: string) => asOwner(ownerUrl, text)

describe('the roles', () => {
  it('are the ones a guard covers, each login unable to bypass row-level security', async () => {
    const roles = await query(`
      select rolname as role, rolcanlogin as login, rolbypassrls as bypass,
        rolinherit as inherit, rolconfig is null as unconfigured
      from pg_roles
      where not rolsuper and rolname not like 'pg\\_%'
      order by rolname
    `)

    expect(roles).toEqual([
      {
        role: 'trainwise_api',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_console',
        login: true,
        bypass: false,
        inherit: false,
        unconfigured: true,
      },
      {
        role: 'trainwise_console_health',
        login: true,
        bypass: false,
        inherit: false,
        unconfigured: true,
      },
      {
        role: 'trainwise_console_tickets',
        login: true,
        bypass: false,
        inherit: false,
        unconfigured: true,
      },
      {
        role: 'trainwise_copy',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_erasure',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_jobs',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_jobs_worker',
        login: true,
        bypass: false,
        inherit: false,
        unconfigured: true,
      },
      {
        role: 'trainwise_mirror',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_relay',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_revoker',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_season_log',
        login: false,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
      {
        role: 'trainwise_support',
        login: true,
        bypass: false,
        inherit: false,
        unconfigured: true,
      },
      {
        role: 'trainwise_worker',
        login: true,
        bypass: false,
        inherit: true,
        unconfigured: true,
      },
    ])
  })

  // The jobs Worker's login takes each role only for one transaction, never inheriting it.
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
        role: 'trainwise_api',
        inherit: false,
        set: true,
        admin: false,
      },
      {
        member: 'trainwise_jobs_worker',
        role: 'trainwise_erasure',
        inherit: false,
        set: true,
        admin: false,
      },
      {
        member: 'trainwise_jobs_worker',
        role: 'trainwise_jobs',
        inherit: false,
        set: true,
        admin: false,
      },
      {
        member: 'trainwise_jobs_worker',
        role: 'trainwise_mirror',
        inherit: false,
        set: true,
        admin: false,
      },
      {
        member: 'trainwise_jobs_worker',
        role: 'trainwise_relay',
        inherit: false,
        set: true,
        admin: false,
      },
      {
        member: 'trainwise_jobs_worker',
        role: 'trainwise_revoker',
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
      // Taken only while a Data Copy reads support email.
      {
        member: 'trainwise_worker',
        role: 'trainwise_copy',
        inherit: false,
        set: true,
        admin: false,
      },
      // Taken only for a transaction about the season log, so a request for an Athlete never holds it.
      {
        member: 'trainwise_worker',
        role: 'trainwise_season_log',
        inherit: false,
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

  it('is granted, whole or by column, to no one but the roles a guard covers, and never to PUBLIC', async () => {
    const offenders = await query(`
      select distinct coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') as grantee
      from pg_class c
      cross join lateral (
        select grantee from aclexplode(c.relacl)
        union all
        select e.grantee from pg_attribute t, aclexplode(t.attacl) e where t.attrelid = c.oid
      ) a
      where c.relnamespace in (${APP_SCHEMAS})
        and a.grantee <> c.relowner
        and coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC')
          not in ('trainwise_api', 'trainwise_console', 'trainwise_console_health', 'trainwise_console_tickets', 'trainwise_copy', 'trainwise_erasure', 'trainwise_jobs', 'trainwise_mirror', 'trainwise_relay', 'trainwise_revoker', 'trainwise_season_log', 'trainwise_support')
    `)

    expect(offenders).toEqual([])
  })

  // A rule or trigger runs as its owner, so it would act past every grant and policy.
  it('has no rule or trigger that could act for the role that wrote to it', async () => {
    const offenders = await query(`
      select ev_class::regclass::text || ' rule ' || rulename as offender
      from pg_rewrite
      where rulename <> '_RETURN'
        and ev_class in (select oid from pg_class where relnamespace in (${APP_SCHEMAS}))
      union all
      select tgrelid::regclass::text || ' trigger ' || tgname from pg_trigger
      where not tgisinternal
        and tgrelid in (select oid from pg_class where relnamespace in (${APP_SCHEMAS}))
    `)

    expect(offenders).toEqual([])
  })
})

const tablePrivileges = (role: string, schemas: string) => `
  with tables as (
    select c.oid, c.oid::regclass::text as name from pg_class c
    where c.relnamespace in (${schemas}) and c.relkind in ('r', 'p', 'v', 'm', 'f')
  ),
  columns as (
    select t.name, p.privilege,
      count(*) filter (where has_column_privilege('${role}', t.oid, a.attnum, p.privilege)) as granted,
      count(*) as total,
      string_agg(a.attname, ', ' order by a.attname)
        filter (where has_column_privilege('${role}', t.oid, a.attnum, p.privilege)) as names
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
  where has_table_privilege('${role}', t.oid, p.privilege)
  order by 1, 2
`

describe('the API', () => {
  it('can only add a waiting message to the outbox, never read or change one', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_api', `select 'outbox'::regnamespace`)
    )

    expect(privileges).toEqual([
      {
        table: 'outbox.messages',
        privilege: 'INSERT',
        columns: 'athlete_id, id, payload, type',
      },
    ])
  })
  // A Command is handled once only while the ledger remembers it.
  it('can claim, read and answer a Command in the ledger, never forget or rename one', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_api', `select 'sync'::regnamespace`)
    )

    expect(privileges).toEqual([
      {
        table: 'sync.handled_commands',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'sync.handled_commands',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'sync.handled_commands',
        privilege: 'UPDATE',
        columns: 'message, outcome, reason',
      },
      {
        table: 'sync.latest_changes',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'sync.latest_changes',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'sync.latest_changes',
        privilege: 'UPDATE',
        columns: 'made_at, phone',
      },
    ])
  })

  // Removing deletes a Goal Event, so its details never stay; a Season Plan Version, a Proposal, their answers and a Pain Report never change.
  // A Forecast is replaced within its week and deleted with its Goal Event, but never moved to another Athlete, Goal Event or week.
  it('can remove a Goal Event, but never change its ID or Athlete, only add Season Plan Versions, Proposals, their answers, Pain Reports and Kept Weeks, never move a Forecast or an Exercise change', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_api', `select 'planning'::regnamespace`)
    )

    expect(privileges).toEqual([
      {
        table: 'planning.exercise_changes',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_changes',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_changes',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_changes',
        privilege: 'UPDATE',
        columns: 'base, changed, changed_at, date, edits, training_load',
      },
      {
        table: 'planning.exercise_marks',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_marks',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_marks',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_marks',
        privilege: 'UPDATE',
        columns:
          'equipment, in_use, mark, marked_at, primary_muscle_group, title, type',
      },
      {
        table: 'planning.forecasts',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.forecasts',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.forecasts',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.forecasts',
        privilege: 'UPDATE',
        columns:
          'day, engine_input, engine_version, forecast, season_plan_version_id, worked_out_at',
      },
      {
        table: 'planning.goal_events',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.goal_events',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.goal_events',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.goal_events',
        privilege: 'UPDATE',
        columns:
          'climbing_meters, course_type, date, distance_meters, minimum_target_seconds, name, priority, removed_at, sport, stretch_target_seconds',
      },
      {
        table: 'planning.kept_weeks',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.kept_weeks',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.pain_reports',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.pain_reports',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.proposal_answers',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.proposal_answers',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.proposals',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.proposals',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_approvals',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_approvals',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_declines',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_declines',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_versions',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_versions',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'planning.threshold_proposal_answers',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'planning.threshold_proposal_answers',
        privilege: 'SELECT',
        columns: 'every column',
      },
    ])
  })

  // Renewing moves only when it runs out, so a token never moves to another Athlete or takes another fingerprint.
  it('can read, make, renew and delete an Export Token, but never change its fingerprint', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_api', `select 'athletes'::regnamespace`)
    )

    expect(
      privileges.filter(({ table }) => table === 'athletes.export_tokens')
    ).toEqual([
      {
        table: 'athletes.export_tokens',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.export_tokens',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.export_tokens',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.export_tokens',
        privilege: 'UPDATE',
        columns: 'expires_at, last_used_at',
      },
    ])
  })

  // An update that could set athlete_id or id would move a row to another Athlete.
  // An Interruption may be removed, since the Update sends them whole; Availability never is.
  it('can read, add and change Availability, Chosen Sports, Coach Settings and Interruptions, and remove an Interruption, but never move one', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_api', `select 'athletes'::regnamespace`)
    )

    expect(
      privileges.filter(({ table }) =>
        [
          'athletes.availabilities',
          'athletes.chosen_sports',
          'athletes.coach_settings',
          'athletes.interruptions',
        ].includes(table)
      )
    ).toEqual([
      {
        table: 'athletes.availabilities',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.availabilities',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.availabilities',
        privilege: 'UPDATE',
        columns: 'double_days, gym_access, minutes_per_week, preferred_days',
      },
      {
        table: 'athletes.chosen_sports',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.chosen_sports',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.chosen_sports',
        privilege: 'UPDATE',
        columns: 'sports, strength_focus',
      },
      {
        table: 'athletes.coach_settings',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.coach_settings',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.coach_settings',
        privilege: 'UPDATE',
        columns:
          'daily_reminder, look_at_activities, notify_check_ins, notify_insights, notify_proposals, notify_questions, notify_weekly_review, notify_workout_reviews, prepare_proposals, proposals_off_at, quiet_from, quiet_hours, quiet_until, reminder_at',
      },
      {
        table: 'athletes.interruptions',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.interruptions',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.interruptions',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.interruptions',
        privilege: 'UPDATE',
        columns:
          'ease_back, ends_on, restriction, starts_on, still_possible, type',
      },
    ])
  })
})

describe('reading across athletes', () => {
  // trainwise_jobs is read-only; of an Import it sees only what finding a stalled one needs, and of a Connection only who is connected to what, never a token.
  it('only reads, of an Import only its Athlete, status and when it last moved, and of a Connection never its token', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_jobs', APP_SCHEMAS)
    )

    expect(
      privileges.filter(({ privilege }) => privilege !== 'SELECT')
    ).toEqual([])
    expect(
      privileges.filter(({ table }) => table.startsWith('providers.'))
    ).toEqual([
      {
        table: 'providers.connections',
        privilege: 'SELECT',
        columns: 'athlete_id, lost_at, provider, provider_athlete_id',
      },
      {
        table: 'providers.imports',
        privilege: 'SELECT',
        columns: 'advanced_at, athlete_id, status',
      },
    ])
  })

  // The hourly run asks for matching where an Athlete's day just ended, and a job asks before it sends PostHog anything, so of their Profile it reads only their time zone and their answer to learning how they use the app.
  it('reads of an Athlete Profile only its time zone and Tracking Choice, with when it was answered', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_jobs', `select 'athletes'::regnamespace`)
    )

    expect(
      privileges.filter(({ table }) => table === 'athletes.athlete_profiles')
    ).toEqual([
      {
        table: 'athletes.athlete_profiles',
        privilege: 'SELECT',
        columns: 'athlete_id, time_zone, tracking_answered_at, tracking_choice',
      },
    ])
  })

  // A job drafts a Season Plan as its Athlete, through asRealAthlete; across athletes it learns only who approved one, to ask for matching, and whose Goal Events fall when, to ask for Forecasts.
  it('reads no Season Plan and of a Goal Event only its Athlete and date, and only who approved a plan', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_jobs', `select 'planning'::regnamespace`)
    )

    expect(privileges).toEqual([
      {
        table: 'planning.goal_events',
        privilege: 'SELECT',
        columns: 'athlete_id, date',
      },
      {
        table: 'planning.season_plan_approvals',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
    ])
  })
})

const MIRRORED = `
  select oid from pg_class
  where oid in ('athletes.sport_thresholds'::regclass, 'athletes.athlete_profiles'::regclass, 'athletes.threshold_history'::regclass, 'athletes.entitlements'::regclass, 'athletes.account_history'::regclass)
`

// Only mirroring Intervals.icu changes a Threshold, and RevenueCat an Entitlement, so no request can, whatever its code does.
describe('the API and what is mirrored', () => {
  it("reads Thresholds, Zones and the Entitlement, and can write none of them, only the Athlete's time zone and consents", async () => {
    const privileges = await query(
      tablePrivileges('trainwise_api', `select 'athletes'::regnamespace`)
    )

    expect(
      privileges.filter((row) =>
        [
          'athletes.sport_thresholds',
          'athletes.athlete_profiles',
          'athletes.threshold_history',
          'athletes.account_history',
          'athletes.entitlements',
        ].includes(String(row.table))
      )
    ).toEqual([
      {
        table: 'athletes.account_history',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.account_history',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.athlete_profiles',
        privilege: 'INSERT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.athlete_profiles',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.athlete_profiles',
        privilege: 'UPDATE',
        columns:
          'coach_agreed, coach_answered_at, coach_wording, health_data_agreed_at, health_data_wording, time_zone, tracking_answered_at, tracking_choice, tracking_wording',
      },
      {
        table: 'athletes.entitlements',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.sport_thresholds',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.threshold_history',
        privilege: 'SELECT',
        columns: 'every column',
      },
    ])
  })
})

describe('the mirror', () => {
  it('writes only Thresholds, Zones and the Entitlement, and reads only what writing them needs', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_mirror', APP_SCHEMAS)
    )

    expect(privileges).toEqual([
      {
        table: 'athletes.account_history',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.athlete_profiles',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.athlete_profiles',
        privilege: 'UPDATE',
        columns: 'resting_heart_rate, thresholds_mirrored_at, weight_kilograms',
      },
      {
        table: 'athletes.entitlements',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.entitlements',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.entitlements',
        privilege: 'UPDATE',
        columns: 'every column',
      },
      {
        table: 'athletes.sport_thresholds',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.sport_thresholds',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.sport_thresholds',
        privilege: 'SELECT',
        columns: 'every column',
      },
      {
        table: 'athletes.sport_thresholds',
        privilege: 'UPDATE',
        columns: 'every column',
      },
      {
        table: 'athletes.threshold_history',
        privilege: 'INSERT',
        columns: 'every column',
      },
      {
        table: 'athletes.threshold_history',
        privilege: 'SELECT',
        columns: 'every column',
      },
    ])
  })

  it('scopes every policy to the one Athlete it acts for, and holds no role, schema or function but what that needs', async () => {
    const offenders = await query(`
      select p.polrelid::regclass::text || ' policy ' || p.polname as offender
      from pg_policy p
      where 'trainwise_mirror'::regrole = any (p.polroles)
        and not (
          p.polrelid in (${MIRRORED})
          and coalesce(pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid))
            = '(athlete_id = ( SELECT athletes.current_athlete_id() AS current_athlete_id))'
          and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), pg_get_expr(p.polqual, p.polrelid))
            = '(athlete_id = ( SELECT athletes.current_athlete_id() AS current_athlete_id))'
        )
      union all
      select p.oid::regprocedure::text from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and has_function_privilege('trainwise_mirror', p.oid, 'EXECUTE')
        and p.oid <> 'athletes.current_athlete_id()'::regprocedure
      union all
      select roleid::regrole::text from pg_auth_members
      where member = 'trainwise_mirror'::regrole
      union all
      select n.nspname || ' ' || a.privilege_type
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.oid in (${APP_SCHEMAS}) and a.grantee = 'trainwise_mirror'::regrole
        and not (n.nspname = 'athletes' and a.privilege_type = 'USAGE')
      union all
      select n.nspname || ' CREATE' from pg_namespace n
      where n.oid in (${APP_SCHEMAS})
        and has_schema_privilege('trainwise_mirror', n.oid, 'CREATE')
    `)

    expect(offenders).toEqual([])
  })
})

describe('the relay', () => {
  it('holds only what relaying, handling and forgetting messages need', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_relay', APP_SCHEMAS)
    )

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

  // USAGE through its own grants: Postgres gives every role USAGE on public, where the relay can call and read nothing.
  it('can use the outbox schema and no other, and create nothing in any', async () => {
    const privileges = await query(`
      select n.nspname as schema, a.privilege_type as privilege
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.oid in (${APP_SCHEMAS}) and a.grantee = 'trainwise_relay'::regrole
      union
      select n.nspname, 'CREATE' from pg_namespace n
      where n.oid in (${APP_SCHEMAS})
        and has_schema_privilege('trainwise_relay', n.oid, 'CREATE')
      union
      select current_database(), 'CREATE'
      where has_database_privilege('trainwise_relay', current_database(), 'CREATE')
      order by 1, 2
    `)

    expect(privileges).toEqual([{ schema: 'outbox', privilege: 'USAGE' }])
  })
})

// It reads the tokens of Athletes already erased, so no other role but the one that adds them reaches them.
describe('the revoker', () => {
  it('reads and forgets kept tokens only, which no other role reads', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_revoker', APP_SCHEMAS)
    )
    const others = await query(`
      select r.rolname || ' ' || p.privilege as offender from pg_roles r
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE')) as p (privilege)
      where not r.rolsuper and r.rolname not like 'pg\\_%'
        and r.rolname <> 'trainwise_revoker'
        and has_any_column_privilege(r.oid, 'providers.revocations', p.privilege)
    `)

    expect(
      privileges.map((row) => `${row.privilege} ${row.table}: ${row.columns}`)
    ).toEqual([
      'DELETE providers.revocations: every column',
      'SELECT providers.revocations: every column',
      // Counting a run, never what is kept or since when.
      'UPDATE providers.revocations: passes',
    ])
    expect(others).toEqual([{ offender: 'trainwise_erasure INSERT' }])
  })

  it('holds no role, function or other schema', async () => {
    const offenders = await query(`
      select p.oid::regprocedure::text as offender from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and has_function_privilege('trainwise_revoker', p.oid, 'EXECUTE')
      union all
      select roleid::regrole::text from pg_auth_members
      where member = 'trainwise_revoker'::regrole
      union all
      select n.nspname || ' ' || a.privilege_type
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.oid in (${APP_SCHEMAS}) and a.grantee = 'trainwise_revoker'::regrole
        and not (n.nspname = 'providers' and a.privilege_type = 'USAGE')
    `)

    expect(offenders).toEqual([])
  })
})

// The waitlist's season log list belongs to no Athlete, so its role reaches nothing else.
describe('the season log', () => {
  it('only adds and removes an address, never reading when it was given', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_season_log', APP_SCHEMAS)
    )

    expect(privileges).toEqual([
      {
        table: 'season_log.subscribers',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'season_log.subscribers',
        privilege: 'INSERT',
        columns: 'email',
      },
      {
        table: 'season_log.subscribers',
        privilege: 'SELECT',
        columns: 'email',
      },
    ])
  })

  it('can use the season_log schema and no other, call no function, hold no role, and create nothing', async () => {
    const reach = await query(`
      select n.nspname as reach, a.privilege_type as privilege
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.oid in (${APP_SCHEMAS}) and a.grantee = 'trainwise_season_log'::regrole
      union
      select n.nspname, 'CREATE' from pg_namespace n
      where n.oid in (${APP_SCHEMAS})
        and has_schema_privilege('trainwise_season_log', n.oid, 'CREATE')
      union
      select current_database(), 'CREATE'
      where has_database_privilege('trainwise_season_log', current_database(), 'CREATE')
      union
      select p.oid::regprocedure::text, 'EXECUTE' from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and has_function_privilege('trainwise_season_log', p.oid, 'EXECUTE')
      union
      select roleid::regrole::text, 'MEMBER' from pg_auth_members
      where member = 'trainwise_season_log'::regrole
      order by 1, 2
    `)

    expect(reach).toEqual([{ reach: 'season_log', privilege: 'USAGE' }])
  })
})

const LOOKED_AT =
  '(athlete_id = ( SELECT athletes.console_athlete_id() AS console_athlete_id))'
const LOOKED_AT_ITSELF =
  "((id = ( SELECT athletes.console_athlete_id() AS console_athlete_id)) OR ((( SELECT athletes.console_athlete_id() AS console_athlete_id) IS NULL) AND (user_id = NULLIF(current_setting('app.console_user_id'::text, true), ''::text))))"

// Only for the Athlete looked at, never a Synthetic one, and only the month it is now.
const RAISES_THIS_MONTH = `(${LOOKED_AT} AND (month = (date_trunc('month'::text, (now() AT TIME ZONE 'UTC'::text)))::date) AND (NOT ( SELECT athletes.synthetic
   FROM athletes.athletes
  WHERE (athletes.id = spend_cap_raises.athlete_id))))`

// An operator reads any Athlete's rows, one Athlete at a time, so each column the role can read is written out here.
describe('the console', () => {
  it("only reads, and only columns that hold no health data, no token and no words of the Athlete, and adds to the audit log, the outbox and a Spend Cap's raises", async () => {
    const privileges = await query(
      tablePrivileges('trainwise_console', APP_SCHEMAS)
    )

    expect(
      privileges.map((row) => `${row.privilege} ${row.table}: ${row.columns}`)
    ).toEqual([
      'SELECT athletes.account_history: athlete_id, delivery_date, failure, happened_at, kind, provider, recorded_at',
      'SELECT athletes.athlete_profiles: athlete_id, coach_agreed, coach_wording, time_zone',
      'SELECT athletes.athletes: every column',
      'SELECT athletes.entitlements: active, athlete_id, billing, ends_at, had_trial, kind, read_at, renews, store',
      // Adds a raise, and neither its time nor a change to one is the console's to give.
      'INSERT coaching.spend_cap_raises: athlete_id, cap_micros, month',
      'SELECT coaching.spend_cap_raises: every column',
      'SELECT coaching.turns: asked_at, athlete_id, cost_micros, held_micros',
      // No UPDATE or DELETE, and neither the time nor the number of a line is the console's to give.
      'INSERT console.audit_lines: action, athlete_id, operator, reason, ticket_number',
      'SELECT console.audit_lines: every column',
      // Asks for a job, and never reads what waits.
      'INSERT outbox.messages: athlete_id, id, payload, type',
      'SELECT planning.goal_events: athlete_id, date, distance_meters, id, priority, removed_at, sport',
      'SELECT planning.proposal_answers: every column',
      'SELECT planning.proposals: athlete_id, drafted_against_id, drafted_at, id',
      'SELECT planning.season_plan_approvals: every column',
      'SELECT planning.season_plan_declines: every column',
      'SELECT planning.season_plan_versions: athlete_id, based_on_id, drafted_at, engine_version, id',
      'SELECT providers.connections: athlete_id, connected_at, lost_at, provider',
      'SELECT providers.deliveries: athlete_id, date, failure, key, provider, status, updated_at',
      'SELECT providers.imports: athlete_id, provider, status',
      'SELECT training.activities: athlete_id, created_at, duration_seconds, id, provider, sport, started_at, started_on, training_load',
      'SELECT training.activity_matches: activity_id, athlete_id, status, workout_date',
    ])
  })

  it('is scoped by every policy to the one Athlete named, PUBLIC ones included, but for reading the audit log', async () => {
    const offenders = await query(`
      select p.polrelid::regclass::text || ' policy ' || p.polname as offender
      from pg_policy p
      where ('trainwise_console'::regrole = any (p.polroles) or 0 = any (p.polroles))
        and not (
          p.polrelid = 'console.audit_lines'::regclass
          and (p.polcmd = 'r'
            or p.polcmd = 'a'
            and pg_get_expr(p.polwithcheck, p.polrelid) = $$(((athlete_id IS NULL) OR ${LOOKED_AT}) AND (action <> ALL (ARRAY['read_health_data'::text, 'closed_health_data'::text, 'opened_ticket'::text, 'closed_ticket'::text, 'reopened_ticket'::text, 'replied_to_ticket'::text])))$$)
        )
        and not (
          p.polrelid = 'outbox.messages'::regclass
          and p.polcmd = 'a'
          and pg_get_expr(p.polwithcheck, p.polrelid) = $$(${LOOKED_AT} AND (type = ANY (ARRAY['catch up activities'::text, 'deliver workouts'::text, 'read entitlement'::text, 'match activities'::text])) AND (payload = '{}'::jsonb))$$
        )
        and not (
          p.polrelid = 'coaching.spend_cap_raises'::regclass
          and p.polcmd = 'a'
          and pg_get_expr(p.polwithcheck, p.polrelid) = $$${RAISES_THIS_MONTH}$$
        )
        and not (
          p.polcmd = 'r'
          and pg_get_expr(p.polqual, p.polrelid) = case p.polrelid::regclass::text
            when 'athletes.athletes' then $$${LOOKED_AT_ITSELF}$$
            else $$${LOOKED_AT}$$
          end
        )
    `)

    expect(offenders).toEqual([])
  })

  it('can use the schemas it reads and no other, call one function, hold no role, and create nothing', async () => {
    const reach = await query(`
      select n.nspname as reach, a.privilege_type as privilege
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.oid in (${APP_SCHEMAS}) and a.grantee = 'trainwise_console'::regrole
      union
      select n.nspname, 'CREATE' from pg_namespace n
      where n.oid in (${APP_SCHEMAS})
        and has_schema_privilege('trainwise_console', n.oid, 'CREATE')
      union
      select current_database(), 'CREATE'
      where has_database_privilege('trainwise_console', current_database(), 'CREATE')
      union
      select p.oid::regprocedure::text, 'EXECUTE' from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and has_function_privilege('trainwise_console', p.oid, 'EXECUTE')
      union
      select roleid::regrole::text, 'MEMBER' from pg_auth_members
      where member = 'trainwise_console'::regrole
      order by 1, 2
    `)

    expect(reach).toEqual([
      { reach: 'athletes', privilege: 'USAGE' },
      { reach: 'athletes.console_athlete_id()', privilege: 'EXECUTE' },
      { reach: 'coaching', privilege: 'USAGE' },
      { reach: 'console', privilege: 'USAGE' },
      { reach: 'outbox', privilege: 'USAGE' },
      { reach: 'planning', privilege: 'USAGE' },
      { reach: 'providers', privilege: 'USAGE' },
      { reach: 'training', privilege: 'USAGE' },
    ])
  })

  // It trusts the Athlete the code names, which no other role's policies may.
  it('is alone in calling console_athlete_id(), and no other role holds it', async () => {
    const others = await query(`
      select rolname as role from pg_roles
      where not rolsuper and rolname not like 'pg\\_%' and rolname <> 'trainwise_console'
        and (
          has_function_privilege(oid, 'athletes.console_athlete_id()', 'EXECUTE')
          or pg_has_role(oid, 'trainwise_console', 'MEMBER')
        )
    `)

    expect(others).toEqual([])
  })
})

// The one role that reads health data for an operator, so each column, and what lets it be read, is written out here.
describe("the console's health data gate", () => {
  it('reads only what it shows, and of the audit log adds only that it read', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_console_health', APP_SCHEMAS)
    )

    expect(
      privileges.map((row) => `${row.privilege} ${row.table}: ${row.columns}`)
    ).toEqual([
      'SELECT athletes.athlete_profiles: athlete_id, time_zone',
      'SELECT athletes.athletes: id, user_id',
      'SELECT athletes.interruptions: athlete_id, ends_on, restriction, starts_on, type',
      'INSERT console.audit_lines: action, athlete_id, operator, reason, ticket_number',
      'SELECT console.audit_lines: action, at, athlete_id, id, operator, reason, ticket_number',
      'SELECT planning.proposals: athlete_id, drafted_at, id, reasons',
      'SELECT planning.season_plan_approvals: every column',
      'SELECT planning.season_plan_versions: athlete_id, drafted_at, id, plan',
      'SELECT training.activities: athlete_id, id, started_at, started_on, training_load',
      'SELECT training.activity_matches: activity_id, athlete_id, status',
      'SELECT wellness.check_ins: answers, athlete_id, day, questions',
      'SELECT wellness.readiness: athlete_id, day, readiness',
    ])
  })

  it('reads through no policy but those that ask what is open, and holds no role', async () => {
    const offenders = await query(`
      select p.polrelid::regclass::text || ' policy ' || p.polname as offender
      from pg_policy p
      where ('trainwise_console_health'::regrole = any (p.polroles) or 0 = any (p.polroles))
        and p.polrelid <> 'console.audit_lines'::regclass
        and not (
          p.polcmd = 'r'
          and pg_get_expr(p.polqual, p.polrelid) ~ '^\\(+(athlete_)?id = \\( SELECT console\\.open_health_athlete_id\\(\\) AS open_health_athlete_id\\)\\)( AND [^|]*)?$'
          and pg_get_expr(p.polqual, p.polrelid) !~ ' OR '
        )
      union all
      select roleid::regrole::text from pg_auth_members
      where 'trainwise_console_health'::regrole in (member, roleid)
        and not (select rolsuper from pg_roles where oid = member)
      union all
      select p.oid::regprocedure::text from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and has_function_privilege('trainwise_console_health', p.oid, 'EXECUTE')
        and p.oid not in ('console.open_health_athlete_id()'::regprocedure, 'console.open_health_line_id()'::regprocedure, 'console.health_closes_at(timestamptz)'::regprocedure)
    `)

    expect(offenders).toEqual([])
  })
})

// The two logins that reach what someone wrote to support: one only adds it, and one only reads it, under an audit line.
describe('support email', () => {
  const reachOf = async (role: string) =>
    (await query(tablePrivileges(role, APP_SCHEMAS))).map(
      (row) => `${row.privilege} ${row.table}: ${row.columns}`
    )

  it('is stored by a login that never reads the subject or the text', async () => {
    expect(await reachOf('trainwise_support')).toEqual([
      'SELECT athletes.athletes: id, user_id',
      'INSERT support.full_hours: every column',
      'INSERT support.messages: attachments, automatic, body, confirmed, cut, fingerprint, from_address, from_name, message_id, subject, ticket_number',
      'SELECT support.messages: confirmed, message_id, received_at, ticket_number',
      'SELECT support.sendings: message_id, ticket_number',
      'INSERT support.tickets: athlete_id, automatic, confirmed, sender',
      'SELECT support.tickets: athlete_id, closed_at, confirmed, match_tried_at, number, sender, state',
      'UPDATE support.tickets: athlete_id, closed_at, last_mail_at, match_tried_at, state',
    ])
  })

  it('is read by a login that reads nothing else of an Athlete', async () => {
    expect(await reachOf('trainwise_console_tickets')).toEqual([
      'INSERT console.audit_lines: action, athlete_id, operator, reason, ticket_number',
      'SELECT console.audit_lines: action, at, ticket_number',
      'SELECT support.messages: attachments, automatic, body, confirmed, cut, from_address, from_name, id, message_id, received_at, subject, ticket_number',
      'INSERT support.replies: answers, body, id, ticket_number',
      'SELECT support.replies: every column',
      'INSERT support.sendings: reply_id, ticket_number',
      'SELECT support.sendings: every column',
      'UPDATE support.sendings: failure, message_id, sent_at, state, tried_at',
      'SELECT support.tickets: athlete_id, automatic, closed_at, last_mail_at, number, opened_at, state',
      'UPDATE support.tickets: closed_at, state',
    ])
  })

  it('is read, and its ticket moved, only in a transaction that wrote an audit line for that ticket', async () => {
    await query(`
      with ticket as (
        insert into support.tickets (sender, confirmed, automatic)
        select 'a@example.com', true, false from generate_series(1, 2) returning number
      ), message as (
        insert into support.messages (ticket_number, fingerprint, from_name, confirmed, automatic, subject, body, cut, attachments)
        select number, number::text, '', true, false, '', 'Private words', false, 0 from ticket
        returning id, ticket_number
      )
      insert into support.replies (id, ticket_number, answers, body)
      select id, ticket_number, id, 'An answer' from message
    `)
    const connection = await connect(consoleTicketsUrl, {
      login: 'console-tickets',
    })
    // The emails and replies read, and the tickets moved, by a transaction that asks for all of them.
    const reached = (auditLine?: string) =>
      connection.transaction(async (tx) => {
        if (auditLine !== undefined) await tx.execute(sql.raw(auditLine))
        const { rows: read } = await tx.execute<{ ticket_number: number }>(
          sql`select ticket_number from support.messages union all select ticket_number from support.replies`
        )
        const { rows: moved } = await tx.execute<{ number: number }>(
          sql`update support.tickets set state = 'waiting' returning number`
        )
        return [read.length, moved.length]
      })

    try {
      expect(await reached()).toEqual([0, 0])
      expect(
        await reached(
          `insert into console.audit_lines (operator, action, reason, ticket_number)
           select 'owner@example.com', 'opened_ticket', 'answering_ticket', min(number) from support.tickets`
        )
      ).toEqual([2, 1])
      expect(await reached()).toEqual([0, 0])
    } finally {
      await connection.close()
    }
  })

  it("is read for an Athlete's Data Copy by a role that reads nothing else, and changes nothing", async () => {
    expect(await reachOf('trainwise_copy')).toEqual([
      'SELECT console.audit_lines: action, at, athlete_id, id, reason, ticket_number',
      'SELECT support.messages: attachments, body, cut, from_address, id, received_at, subject, ticket_number',
      'SELECT support.replies: every column',
      'SELECT support.sendings: reply_id, state',
      'SELECT support.tickets: athlete_id, closed_at, number, opened_at, state',
    ])
    expect(
      await query(`
        select p.oid::regprocedure::text as function from pg_proc p
        where p.pronamespace in (${APP_SCHEMAS})
          and has_function_privilege('trainwise_copy', p.oid, 'EXECUTE')
        union all
        select roleid::regrole::text from pg_auth_members
        where member = 'trainwise_copy'::regrole
      `)
    ).toEqual([{ function: 'athletes.current_athlete_id()' }])
  })

  it('shows an Athlete only confirmed email from an address named, the replies sent to it and the audit lines about them, and an everyday request none', async () => {
    await query(`
      with athlete as (
        insert into athletes.athletes (id, user_id, created_at)
        values (gen_random_uuid(), 'user_mine', now()), (gen_random_uuid(), 'user_theirs', now()) returning id, user_id
      ), ticket as (
        insert into support.tickets (athlete_id, sender, confirmed, automatic)
        select id, user_id, true, false from athlete returning number, sender
      )
      insert into support.messages (ticket_number, fingerprint, from_address, from_name, confirmed, automatic, subject, body, cut, attachments)
      select number, gen_random_uuid(), address, '', confirmed, false, '', sender || ' ' || address || ' ' || confirmed, false, 0
      from ticket, unnest('{named@example.com,other@example.com}'::text[]) address, unnest('{true,false}'::boolean[]) confirmed;
      insert into support.replies (id, ticket_number, answers, body)
      select gen_random_uuid(), ticket_number, id, 'to ' || body || ' ' || state
      from support.messages, unnest('{sending,sent,failed}'::text[]) state where body like 'user_%';
      insert into support.sendings (reply_id, ticket_number, state, sent_at, failure)
      select id, ticket_number, state, case state when 'sent' then now() end, case state when 'failed' then 'refused' end
      from support.replies, substring(body from '[a-z]+$') state where body like 'to user_%';
      insert into console.audit_lines (operator, athlete_id, action, reason)
      select 'owner@example.com', id, 'opened_athlete', case user_id when 'user_mine' then 'incident' else 'checking_fix' end
      from athletes.athletes where user_id in ('user_mine', 'user_theirs')
    `)
    const connection = await connect(workerUrl)
    const read = (table: string, column: string, ...first: string[]) =>
      connection.asUser('user_mine', async ({ tx }) => {
        for (const statement of first) await tx.execute(sql.raw(statement))
        const { rows } = await tx.execute<{ read: unknown }>(
          sql.raw(`select ${column} as read from ${table}`)
        )
        return rows.map((row) => row.read)
      })
    const asCopy = 'set local role trainwise_copy'
    const named = `select set_config('app.copying_addresses', 'named@example.com', true)`

    try {
      expect(await read('support.messages', 'body', named, asCopy)).toEqual([
        'user_mine named@example.com true',
      ])
      expect(
        (await read('support.replies', 'body', named, asCopy)).toSorted(
          (a, b) => String(a).localeCompare(String(b))
        )
      ).toEqual([
        'to user_mine named@example.com true sending',
        'to user_mine named@example.com true sent',
      ])
      expect(await read('support.messages', 'body', asCopy)).toEqual([])
      expect(await read('support.replies', 'body', asCopy)).toEqual([])
      expect(await read('support.tickets', 'number', asCopy)).toHaveLength(1)
      expect(await read('console.audit_lines', 'reason', asCopy)).toEqual([
        'incident',
      ])
      for (const table of [
        'console.audit_lines',
        'support.messages',
        'support.replies',
        'support.sendings',
        'support.tickets',
      ])
        await expect(read(table, '1')).rejects.toMatchObject({
          cause: { code: '42501' },
        })
    } finally {
      await connection.close()
    }
  })

  it('gives the role back after each read of a Data Copy', async () => {
    const connection = await connect(workerUrl)
    try {
      const after = await connection.asUser(
        'user_reading',
        async ({ tx, forAthlete }) => {
          const roles: unknown[] = []
          for (const table of [...supportCopier, ...consoleCopier]) {
            await table.page(forAthlete(randomUUID()), undefined, [])
            const { rows } = await tx.execute<{ role: string }>(
              sql`select current_user as role`
            )
            roles.push(rows[0]?.role)
          }
          return new Set(roles)
        }
      )

      expect(after).toEqual(new Set(['trainwise_worker']))
    } finally {
      await connection.close()
    }
  })

  it('gives neither login a role, nor anyone else their functions', async () => {
    const offenders = await query(`
      select roleid::regrole::text || ' ' || member::regrole::text as offender from pg_auth_members
      where roleid in ('trainwise_support'::regrole, 'trainwise_console_tickets'::regrole)
          and not (select rolsuper from pg_roles where oid = member)
        or member in ('trainwise_support'::regrole, 'trainwise_console_tickets'::regrole)
      union all
      select r.rolname || ' ' || p.oid::regprocedure::text from pg_proc p, pg_roles r
      where p.pronamespace in (${APP_SCHEMAS})
        and not r.rolsuper and r.rolname not like 'pg\\_%'
        and has_function_privilege(r.oid, p.oid, 'EXECUTE')
        and (p.pronamespace = 'support'::regnamespace or r.rolname in ('trainwise_support', 'trainwise_console_tickets'))
        and (r.rolname, p.proname) not in (
          ('trainwise_support', 'sender'), ('trainwise_support', 'athlete_id'),
          ('trainwise_console_tickets', 'audited_ticket')
        )
    `)

    expect(offenders).toEqual([])
  })
})

const OWN_ATHLETE =
  '(athlete_id = ( SELECT athletes.current_athlete_id() AS current_athlete_id))'

// Erasing an account deletes everything, so the role that may is held to the one Athlete it acts for.
describe('the erasure', () => {
  // Besides deleting, it only remembers its User was erased, and forgets that a day later.
  it('only deletes, and moves audit lines off the Athlete, reading no more than the column each delete is filtered by', async () => {
    const privileges = await query(
      tablePrivileges('trainwise_erasure', APP_SCHEMAS)
    )

    expect(privileges).toEqual([
      {
        table: 'athletes.account_history',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.account_history',
        privilege: 'SELECT',
        columns: 'athlete_id, recorded_at',
      },
      {
        table: 'athletes.athlete_profiles',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.athlete_profiles',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.athletes',
        privilege: 'DELETE',
        columns: 'every column',
      },
      { table: 'athletes.athletes', privilege: 'SELECT', columns: 'id' },
      {
        table: 'athletes.availabilities',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.availabilities',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.chosen_sports',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.chosen_sports',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.coach_settings',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.coach_settings',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.entitlements',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.entitlements',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.erased_users',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.erased_users',
        privilege: 'INSERT',
        columns: 'user_id',
      },
      {
        table: 'athletes.erased_users',
        privilege: 'SELECT',
        columns: 'erased_at',
      },
      {
        table: 'athletes.export_tokens',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.export_tokens',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.interruptions',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.interruptions',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.sport_thresholds',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.sport_thresholds',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'athletes.threshold_history',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'athletes.threshold_history',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'coaching.batches',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'coaching.batches',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'coaching.conversations',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'coaching.conversations',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'coaching.insights',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'coaching.insights',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'coaching.lost_sends',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'coaching.lost_sends',
        privilege: 'SELECT',
        columns: 'custom_id, sent_at',
      },
      {
        table: 'coaching.spend_cap_raises',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'coaching.spend_cap_raises',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'coaching.turns',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'coaching.turns',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'coaching.workout_reviews',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'coaching.workout_reviews',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      // Taking the Athlete's ID off what operators did, which stays.
      {
        table: 'console.audit_lines',
        privilege: 'UPDATE',
        columns: 'athlete_id, erased',
      },
      {
        table: 'outbox.handled_messages',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'outbox.handled_messages',
        privilege: 'SELECT',
        columns: 'message_id',
      },
      {
        table: 'outbox.messages',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'outbox.messages',
        privilege: 'SELECT',
        columns: 'athlete_id, id',
      },
      {
        table: 'planning.exercise_changes',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_changes',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.exercise_marks',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.exercise_marks',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.forecasts',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.forecasts',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.goal_events',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.goal_events',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.kept_weeks',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.kept_weeks',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.pain_reports',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.pain_reports',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.proposal_answers',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.proposal_answers',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.proposals',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.proposals',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.season_plan_approvals',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_approvals',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.season_plan_declines',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_declines',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.season_plan_versions',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.season_plan_versions',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'planning.threshold_proposal_answers',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'planning.threshold_proposal_answers',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'providers.connections',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'providers.connections',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'providers.deliveries',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'providers.deliveries',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'providers.delivery_leases',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'providers.delivery_leases',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'providers.hevy_exercises',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'providers.hevy_exercises',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'providers.hevy_routines',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'providers.hevy_routines',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'providers.imports',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'providers.imports',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'providers.revocations',
        privilege: 'INSERT',
        columns: 'id, sealed',
      },
      {
        table: 'support.tickets',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'support.tickets',
        privilege: 'SELECT',
        columns: 'athlete_id, closed_at, last_mail_at, sender',
      },
      {
        table: 'sync.handled_commands',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'sync.handled_commands',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'sync.latest_changes',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'sync.latest_changes',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'training.activities',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'training.activities',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'training.activity_matches',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'training.activity_matches',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'training.activity_questions',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'training.activity_questions',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'training.missed_workouts',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'training.missed_workouts',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'training.perceived_efforts',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'training.perceived_efforts',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'training.removed_activities',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'training.removed_activities',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'training.update_counters',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'training.update_counters',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'wellness.check_ins',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'wellness.check_ins',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'wellness.fetches',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'wellness.fetches',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'wellness.measures',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'wellness.measures',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
      {
        table: 'wellness.readiness',
        privilege: 'DELETE',
        columns: 'every column',
      },
      {
        table: 'wellness.readiness',
        privilege: 'SELECT',
        columns: 'athlete_id',
      },
    ])
  })

  it('scopes every policy to the one Athlete it acts for, and holds no role, schema or function but what that needs', async () => {
    const offenders = await query(`
      select p.polrelid::regclass::text || ' policy ' || p.polname as offender
      from pg_policy p
      where 'trainwise_erasure'::regrole = any (p.polroles)
        and not (
          -- Remembering its User was erased, which no other User's session can be refused by.
          (p.polrelid = 'athletes.erased_users'::regclass and p.polcmd = 'a' and p.polqual is null
            and pg_get_expr(p.polwithcheck, p.polrelid) = '(user_id = NULLIF(current_setting(''app.user_id''::text, true), ''''::text))')
          -- Keeping a token to revoke later, only while the Athlete it erases is still there.
          or (p.polrelid = 'providers.revocations'::regclass and p.polcmd = 'a'
            and pg_get_expr(p.polwithcheck, p.polrelid) = '(( SELECT athletes.current_athlete_id() AS current_athlete_id) IS NOT NULL)')
          -- Moving the Athlete's own audit lines to an ID that is not theirs.
          or (p.polrelid = 'console.audit_lines'::regclass and p.polcmd = 'w'
            and pg_get_expr(p.polqual, p.polrelid) = '${OWN_ATHLETE}'
            and pg_get_expr(p.polwithcheck, p.polrelid) = '(erased AND (athlete_id <> ( SELECT athletes.current_athlete_id() AS current_athlete_id)))')
          or p.polcmd in ('r', 'd') and p.polwithcheck is null
          and (
            pg_get_expr(p.polqual, p.polrelid) = '${OWN_ATHLETE}'
            or (p.polrelid = 'athletes.athletes'::regclass
              and pg_get_expr(p.polqual, p.polrelid) = '(id = ( SELECT athletes.current_athlete_id() AS current_athlete_id))')
            or (p.polrelid = 'athletes.account_history'::regclass
              and pg_get_expr(p.polqual, p.polrelid) = '(recorded_at < (now() - ''90 days''::interval))')
            -- Tickets no Athlete was found for, from the erased User's addresses, and any closed, or left with no Athlete, a year ago.
            or (p.polrelid = 'support.tickets'::regclass
              and pg_get_expr(p.polqual, p.polrelid) in (
                '((closed_at < (now() - ''1 year''::interval)) OR ((athlete_id IS NULL) AND (closed_at IS NULL) AND (last_mail_at < (now() - ''1 year''::interval))))',
                '((athlete_id IS NULL) AND (sender = ANY (string_to_array(current_setting(''app.erasing_addresses''::text, true), ''\n''::text))))'
              ))
            or (p.polrelid = 'athletes.erased_users'::regclass
              and pg_get_expr(p.polqual, p.polrelid) = '(erased_at < (now() - ''1 day''::interval))')
            -- Forgetting a send whose answer was lost, which names no Athlete, once it could make no batch.
            or (p.polrelid = 'coaching.lost_sends'::regclass
              and pg_get_expr(p.polqual, p.polrelid) = '(sent_at < (now() - ''00:02:00''::interval))')
            or (p.polrelid = 'outbox.handled_messages'::regclass
              and pg_get_expr(p.polqual, p.polrelid) = '(message_id IN ( SELECT messages.id
   FROM outbox.messages
  WHERE ${OWN_ATHLETE.replace('athlete_id', 'messages.athlete_id')}))')
          )
        )
      union all
      select p.oid::regprocedure::text from pg_proc p
      where p.pronamespace in (${APP_SCHEMAS})
        and has_function_privilege('trainwise_erasure', p.oid, 'EXECUTE')
        and p.oid <> 'athletes.current_athlete_id()'::regprocedure
      union all
      select roleid::regrole::text from pg_auth_members
      where member = 'trainwise_erasure'::regrole
      union all
      select n.nspname || ' ' || a.privilege_type
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.oid in (${APP_SCHEMAS}) and a.grantee = 'trainwise_erasure'::regrole
        and a.privilege_type <> 'USAGE'
      union all
      select n.nspname || ' CREATE' from pg_namespace n
      where n.oid in (${APP_SCHEMAS})
        and has_schema_privilege('trainwise_erasure', n.oid, 'CREATE')
    `)

    expect(offenders).toEqual([])
  })
})
