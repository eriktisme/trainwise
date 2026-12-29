import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete, DATA_COPY_END } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { COPIERS } from '@/domain/data-copy'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const ask = async (userId: string, path: string) =>
  fetch(`${environment.services.api?.url}${path}`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })

const fake = (path: string, body: unknown) =>
  fetch(`${environment.services.intervals?.url}/_fake/clerk/${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

const SECRET = 'never-in-a-copy'

/*
 * A row or more in every table the Data Copy holds, for each Athlete `id`,
 * whose ID stands where their own words would, so a row of another's shows.
 * The Activities are longer than a part and a page, and the Threshold's
 * history than a page, its times only microseconds apart.
 */
const ROWS = [
  `athletes.account_history (athlete_id, kind, happened_at) select id, 'signed in', now()`,
  `athletes.entitlements (athlete_id) select id`,
  `athletes.export_tokens (athlete_id, token_hash, created_at, expires_at) select id, '${SECRET}', now(), now()`,
  `athletes.availabilities (athlete_id, minutes_per_week, preferred_days, double_days, gym_access) select id, 300, '[]', '[]', false`,
  `athletes.chosen_sports (athlete_id, sports) select id, '["running"]'`,
  `athletes.coach_settings (athlete_id, notify_proposals, notify_questions, daily_reminder, reminder_at, quiet_hours, quiet_from, quiet_until, look_at_activities, prepare_proposals)
   select id, true, true, true, '07:00', true, '22:00', '07:00', true, true`,
  `athletes.interruptions (id, athlete_id, type, starts_on) select gen_random_uuid(), id, 'surgery', current_date`,
  `athletes.sport_thresholds (athlete_id, sport, pace_zones, power_zones, heart_rate_zones) select id, 'running', '[]', '[]', '[]'`,
  `athletes.threshold_history (athlete_id, sport, measure, value, set_at)
   select id, 'cycling', 'power', 200 + n, now() + n * interval '1 microsecond' from generate_series(1, 1100) n, `,
  `planning.goal_events (id, athlete_id, name, date, sport, distance_meters, priority) select gen_random_uuid(), id, 'Race of ' || id, current_date, 'running', 10000, 'A'`,
  `planning.season_plan_versions (id, athlete_id, engine_version, engine_input, plan) select id, id, '0', '{}', '{}'`,
  `planning.season_plan_approvals (version_id, athlete_id) select id, id`,
  `planning.season_plan_declines (version_id, athlete_id) select id, id`,
  `planning.proposals (id, athlete_id, drafted_against_id, engine_version, engine_input, changes, reasons) select id, id, id, '0', '{}', '[]', '[]'`,
  `planning.proposal_answers (proposal_id, athlete_id, answer) select id, id, 'declined'`,
  `planning.threshold_proposal_answers (proposal_id, athlete_id, sport, measure, current, proposed, evidence_through, answer, engine_version, engine_input)
   select id, id, 'cycling', 'power', 250, 260, current_date, 'declined', '0', '{}'`,
  `planning.pain_reports (id, athlete_id, reported_on, area, severity, changes_movement) select id, id, current_date, 'knee', 'mild', false`,
  `planning.forecasts (athlete_id, goal_event_id, week_of, day, engine_version, engine_input, forecast) select id, id, date_trunc('week', now())::date, now()::date, '0', '{}', '{}'`,
  `planning.kept_weeks (athlete_id, week_of, kept, planned_load, done_load) select id, date_trunc('week', now())::date, true, 200, 180`,
  `planning.exercise_changes (athlete_id, workout_id, date, base, edits, changed, training_load, changed_at) select id, id, current_date, 'base', '[]', '[]', 30, now()`,
  `planning.exercise_marks (athlete_id, hevy_template_id, mark, title, type, primary_muscle_group, equipment, marked_at) select id, 'D04AC939', 'avoid', 'Squat', 'weight_reps', 'quadriceps', 'barbell', now()`,
  `training.activities (id, athlete_id, sport, name, started_at, duration_seconds, training_load)
   select gen_random_uuid(), id, 'running', repeat(id::text, 1000), now(), 60, 1 from generate_series(1, 60), `,
  `training.removed_activities (id, athlete_id) select id, id`,
  `training.activity_matches (activity_id, athlete_id, status) select id, id, 'extra'`,
  `training.missed_workouts (workout_id, athlete_id, date, sport) select id, id, current_date, 'running'`,
  `training.perceived_efforts (activity_id, athlete_id, effort) select id, id, 6`,
  `training.activity_questions (activity_id, athlete_id, reasons, expires_on) select id, id, '{cut-short}', current_date`,
  `wellness.measures (athlete_id, provider, account, day, measure, value, unit, plausible)
   select id, 'intervals.icu', id, current_date, (enum_range(null::wellness.measure))[1], 48, 'bpm', true`,
  `wellness.fetches (athlete_id, provider, fetched_at) select id, 'intervals.icu', now()`,
  `wellness.readiness (athlete_id, day, engine_version, engine_input, engine_input_hash, readiness, worked_out_at) select id, current_date, '0', '{}', '${SECRET}', '{}', now()`,
  `wellness.check_ins (athlete_id, day, questions, doubts, engine_version, decided_at) select id, current_date, '["energy"]', '[]', '0', now()`,
  `coaching.turns (id, athlete_id, conversation_id, question, answer, outcome, messages) select id, id, id, 'Why? ' || id, 'Because.', 'answered', '["${SECRET}"]'`,
  `coaching.conversations (id, athlete_id, pinned_at) select id, id, now()`,
  `coaching.insights (id, athlete_id, kind, subject, reason, raised_on) select id, id, 'low-readiness-mornings', 'readiness', '{}', current_date`,
  `coaching.workout_reviews (activity_id, athlete_id, read_at) select id, id, now()`,
  `coaching.spend_cap_raises (athlete_id, month, cap_micros) select id, date_trunc('month', now())::date, 15000000`,
  `providers.connections (athlete_id, provider, provider_athlete_id, scope, sealed_access_token, sealed_refresh_token, connected_at) select id, 'intervals.icu', id, 'ACTIVITY:READ', '${SECRET}', '${SECRET}', now()`,
  `providers.imports (athlete_id, provider, connected_at, status) select id, 'intervals.icu', now(), (enum_range(null::providers.import_status))[1]`,
  `providers.deliveries (athlete_id, provider, key, date, status) select id, 'intervals.icu', id, current_date, (enum_range(null::providers.delivery_status))[1]`,
  `providers.hevy_routines (athlete_id, slot, routine_id, folder_id) select id, 0, id, 1`,
  `providers.hevy_exercises (athlete_id, exercise_template_id, title, type, primary_muscle_group, secondary_muscle_groups, equipment, is_custom, fetched_at)
   select id, 'D04AC939', 'Squat', 'weight_reps', 'quadriceps', '{}', 'barbell', false, now()`,
  `sync.handled_commands (athlete_id, command_id, name, outcome) select id, id, 'reportPain', 'accepted'`,
  `sync.latest_changes (athlete_id, part, made_at, phone) select id, 'availability', now(), id`,
  `support.tickets (athlete_id, sender, confirmed, automatic) select id, 'copied@example.com', true, false`,
  ...[
    { from: 'copied@example.com', confirmed: true, body: "'Help ' || id" },
    { from: 'copied@example.com', confirmed: false, body: `'${SECRET}'` },
    {
      from: 'no-longer-mine@example.com',
      confirmed: true,
      body: `'${SECRET}'`,
    },
  ].map(
    ({ from, confirmed, body }) =>
      `support.messages (ticket_number, fingerprint, from_address, from_name, confirmed, automatic, subject, body, cut, attachments)
       select (select number from support.tickets where athlete_id = id), gen_random_uuid(), '${from}', '', ${confirmed}, false, 'Help', ${body}, false, 0`
  ),
  // Two replies to that first email, of which one gave no clear answer whether it arrived.
  ...['sent', 'sending'].flatMap((state) => [
    `support.replies (id, ticket_number, answers, body)
     select gen_random_uuid(), (select number from support.tickets where athlete_id = id),
       (select messages.id from support.messages where body = 'Help ' || id.id), 'Reply ${state} ' || id`,
    `support.sendings (reply_id, ticket_number, state, sent_at)
     select (select replies.id from support.replies where body = 'Reply ${state} ' || id.id),
       (select number from support.tickets where athlete_id = id), '${state}', case '${state}' when 'sent' then now() end`,
  ]),
  `console.audit_lines (operator, athlete_id, action, reason, ticket_number) select '${SECRET}', id, 'read_health_data', 'answering_ticket', 7`,
  // A Ticket with no email of theirs to show, so not in the copy.
  `support.tickets (athlete_id, sender, confirmed, automatic) select id, 'no-longer-mine@example.com', true, false`,
]

// The rows of a table a copy should hold; the rest name their Athlete.
const THEIRS: Readonly<Record<string, (athleteId: string) => string>> = {
  'athletes.athletes': (id) => `id = '${id}'`,
  'support.tickets': (id) =>
    `athlete_id = '${id}' and sender = 'copied@example.com'`,
  'support.replies': (id) => `body like 'Reply % ${id}'`,
  'support.messages': (id) => `body = 'Help ${id}'`,
}

// One round trip for all of them, since a connection a table would take most of this file's budget.
const seed = (athleteIds: readonly string[]) => {
  const ids = `unnest('{${athleteIds.join(',')}}'::uuid[]) as id`
  return asOwner(
    ownerUrl,
    ROWS.map(
      (rows) =>
        `insert into ${rows}${rows.trimEnd().endsWith(',') ? '' : ' from'} ${ids}`
    ).join(';\n')
  )
}

const athleteOf = async (userId: string) =>
  Athlete.parse(await (await ask(userId, '/v1/me')).json()).id

describe('the Data Copy', () => {
  it('holds every row of the Athlete from every context, their email, no key, and nothing of another Athlete', async () => {
    const mine = await athleteOf('user_copied')
    const theirs = await athleteOf('user_other')
    await seed([mine, theirs])
    await fake('users', {
      id: 'user_copied',
      email: 'Copied@Example.com',
      verified: true,
    })

    const response = await ask('user_copied', '/v1/me/data')
    const text = await response.text()
    const copy = JSON.parse(text) as Record<string, Record<string, unknown[]>>

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(copy).toMatchObject({
      emails: ['Copied@Example.com'],
      support: {
        note: expect.stringContaining('support@trainwise.dev'),
        replies: expect.arrayContaining([
          expect.objectContaining({ body: `Reply sent ${mine}`, note: null }),
          expect.objectContaining({
            body: `Reply sending ${mine}`,
            note: 'This reply may not have arrived.',
          }),
        ]),
      },
      console: {
        auditLines: [
          {
            at: expect.any(String),
            action: 'Read your health data',
            reason: 'To answer an email to support',
            ticketNumber: 7,
          },
        ],
      },
      athletes: { athletes: [{ id: mine, userId: 'user_copied' }] },
    })
    const tables = Object.entries(COPIERS).flatMap(([context, copier]) =>
      copier.map(({ name, title }) => ({ context, name, title }))
    )
    const kept = await asOwner(
      ownerUrl,
      tables
        .map(
          ({ name }, at) =>
            `select ${at} as at, '${name}' as name, count(*)::int as count from ${name}
             where ${THEIRS[name]?.(mine) ?? `athlete_id = '${mine}'`}`
        )
        .join(' union all ') + ' order by at'
    )
    expect(
      tables.map(({ context, name, title }, at) => ({
        at,
        name,
        count: copy[context]?.[title]?.length,
      }))
    ).toEqual(kept)
    expect(kept.filter(({ count }) => count === 0)).toEqual([])
    expect(text).toContain(`Race of ${mine}`)
    expect(text).not.toContain(theirs)
    expect(text).not.toContain(SECRET)
    expect(text.endsWith(DATA_COPY_END)).toBe(true)
  })

  it('is not made while Clerk cannot say the email, and asks the Athlete to try again', async () => {
    await fake('users/fail', { status: 503 })

    const response = await ask('user_copied', '/v1/me/data')

    expect(response.status).toBe(503)
    expect(response.headers.get('Retry-After')).toBe('60')
  })
})
