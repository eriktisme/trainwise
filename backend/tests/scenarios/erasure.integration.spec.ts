import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  Athlete,
  type Command,
  CommandAnswers,
  type CommandName,
  type CommandPayload,
  DEFAULT_COACH_SETTINGS,
  ErasedAccount,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { FAKE_GATEWAY_TOKEN } from '@/tests/fake-intervals/claude'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { migratedDatabase } from '@/tests/database'
import {
  FAKE_REVENUECAT_KEY,
  FAKE_REVENUECAT_PROJECT,
} from '@/tests/fake-revenuecat/app'
import { handledOf, rowsOf } from '@/tests/erasure'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { inDays } from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals', 'revenuecat'],
    // Measuring every Activity paced as Intervals.icu asks would take most of this file's budget.
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      intervalsPaceFactor: '100',
    },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 12 })
})

const command = <N extends CommandName>(
  name: N,
  payload: CommandPayload<N>
): Command => ({
  id: uuidv7(),
  name,
  payload,
  createdAt: new Date().toISOString(),
})

type Connection = Awaited<ReturnType<typeof athletes.connectAs>>

// Everything an Athlete can tell TrainWise or have it bring in: a Connection's Import, Activities, Thresholds, a Goal Event, the Chosen Sports, Availability, time off, an approved Season Plan and the Workouts it sent, and the messages and Commands that carried them.
const everythingOf = async (userId: string, connection: Connection) => {
  const draft = uuidv7()
  const declined = uuidv7()
  await athletes.importEnded(connection)
  const answers = CommandAnswers.parse(
    await (
      await athletes.as(userId, '/v1/commands', {
        method: 'POST',
        body: JSON.stringify({
          commands: [
            command('addGoalEvent', {
              id: uuidv7(),
              name: 'Autumn marathon',
              // Near, as Base fills every Week before a far-off race and makes the plan slow to draft.
              date: inDays(182),
              sport: 'running',
              distanceMeters: 42_195,
              priority: 'A',
              minimumTarget: { kind: 'finish' },
              stretchTarget: null,
            }),
            command('setAvailability', {
              hoursPerWeek: 6,
              preferredDays: [
                { day: 'tuesday', times: ['evening'] },
                { day: 'thursday', times: ['evening'] },
                { day: 'sunday', times: ['morning'] },
              ],
              doubleDays: [],
              gymAccess: false,
            }),
            command('chooseSports', { sports: ['running', 'strength'] }),
            command('setCoachSettings', {
              ...DEFAULT_COACH_SETTINGS,
              dailyReminder: true,
            }),
            command('addInterruption', {
              id: uuidv7(),
              type: 'surgery',
              startsOn: '2026-05-04',
              endsOn: '2026-05-31',
              restriction: 'no-training',
            }),
            command('draftSeasonPlan', {
              id: draft,
              startsOn: new Date().toISOString().slice(0, 10),
            }),
            command('approveSeasonPlan', { id: draft }),
            // A second Draft, declined, so the Athlete has a decline to erase too.
            command('draftSeasonPlan', {
              id: declined,
              startsOn: new Date().toISOString().slice(0, 10),
            }),
            command('declineSeasonPlan', { id: declined }),
            command('reportPain', {
              id: uuidv7(),
              area: 'knee',
              severity: 'mild',
              changesMovement: false,
            }),
          ],
        }),
      })
    ).json()
  ).answers
  expect(answers.map(({ status }) => status)).toEqual([
    'accepted',
    'accepted',
    'accepted',
    'accepted',
    'accepted',
    'accepted',
    'accepted',
    'accepted',
    'accepted',
    'accepted',
  ])
  return connection.athleteId
}

// Both hold the one fake Intervals.icu account, so a deletion there leaves each a removed Activity's IDs, and a run today a Match.
const bothRemoveAnActivity = async (athleteIds: readonly string[]) => {
  const webhook = (type: string, ids = ['i9001']) =>
    athletes.fake('/_fake/webhooks/send', {
      to: `${environment.services.api?.url}/providers/intervals/webhook`,
      secret: LOCAL_WEBHOOK_SECRET,
      events: ids.map((activityId) => ({ type, activityId })),
    })
  const stored = (count: number, table: string) =>
    waitForRows(
      ownerUrl,
      `select athlete_id from ${table} where provider_activity_id = 'i9001'`,
      (rows) => rows.length === count
    )
  await athletes.fake('/_fake/activities/upload', { id: 'i9001' })
  await athletes.fake('/_fake/activities/upload', { id: 'i9002' })
  await webhook('ACTIVITY_UPLOADED', ['i9001', 'i9002'])
  await stored(athleteIds.length, 'training.activities')
  await athletes.fake('/_fake/activities/i9001/delete', {})
  await webhook('ACTIVITY_DELETED')
  await stored(athleteIds.length, 'training.removed_activities')
  // Every message handled, those drafting after a change 2 s later included, so none lands mid-test.
  await waitForRows(
    ownerUrl,
    `select m.id from outbox.messages m
     left join outbox.handled_messages h on h.message_id = m.id
     where h.message_id is null and m.dead_at is null`,
    (rows) => rows.length === 0
  )
  // A Workout is missed only once its day has ended everywhere, and the Season Plan starts today.
  await asOwner(
    ownerUrl,
    `insert into training.missed_workouts (workout_id, athlete_id, date, sport)
     select gen_random_uuid(), id, current_date - 2, 'running' from unnest($1::uuid[]) as id`,
    [athleteIds]
  )
  // Nothing drafts a Proposal yet, so each gets a declined one against their current plan.
  await asOwner(
    ownerUrl,
    `with drafted as (
       insert into planning.proposals (id, athlete_id, drafted_against_id, engine_version, engine_input, changes, reasons)
       select gen_random_uuid(), a.athlete_id, a.version_id, '0', '{}', '[]', '[]'
       from planning.season_plan_approvals a where a.athlete_id = any($1::uuid[])
       returning id, athlete_id
     )
     insert into planning.proposal_answers (proposal_id, athlete_id, answer)
     select id, athlete_id, 'declined' from drafted`,
    [athleteIds]
  )
  // Their Activities show no moved Threshold, so each gets a declined Threshold Proposal.
  await asOwner(
    ownerUrl,
    `insert into planning.threshold_proposal_answers
       (proposal_id, athlete_id, sport, measure, current, proposed, evidence_through, answer, engine_version, engine_input)
     select gen_random_uuid(), id, 'cycling', 'power', 250, 260, current_date, 'declined', '0', '{}'
     from unnest($1::uuid[]) as id`,
    [athleteIds]
  )
}

// The fake Claude's Message Batches API, as the Coach reaches it through the gateway.
const batchesApi = (path: string, init?: RequestInit) =>
  fetch(
    `${environment.services.intervals?.url}/anthropic/v1/messages/batches${path}`,
    {
      ...init,
      headers: {
        'cf-aig-authorization': `Bearer ${FAKE_GATEWAY_TOKEN}`,
        'content-type': 'application/json',
      },
    }
  )

const tokens = async () =>
  (await athletes.fake('/_fake/tokens')) as {
    issued: string[]
    revoked: string[]
  }

describe('erasing an account', () => {
  it('deletes every row of that Athlete and none of another, their PostHog person, and the User at Clerk, and revokes nothing while another holds the same Intervals.icu account', async () => {
    // One after the other, so the fake issues their tokens in this order.
    const erasedConnection = await athletes.connectAs('user_erased')
    const keptConnection = await athletes.connectAs('user_kept')
    const [erased, kept] = await Promise.all([
      everythingOf('user_erased', erasedConnection),
      everythingOf('user_kept', keptConnection),
    ])
    await bothRemoveAnActivity([erased, kept])
    // Hevy's slots, as sending to a connected Hevy leaves them; hevy-strength.integration.spec.ts sends them for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into providers.hevy_routines (athlete_id, slot, routine_id, folder_id) values ($1, 0, 'routine', 1)`,
        [athleteId]
      )
    // A copy of their Hevy exercise list; hevy-exercises.integration.spec.ts reads one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into providers.hevy_exercises (athlete_id, exercise_template_id, title, type, primary_muscle_group, secondary_muscle_groups, equipment, is_custom, fetched_at)
         values ($1, 'D04AC939', 'Squat (Barbell)', 'weight_reps', 'quadriceps', '{}', 'barbell', false, now())`,
        [athleteId]
      )
    // An exercise changed by hand and one avoided; exercise-changes.integration.spec.ts changes and marks them for real.
    for (const athleteId of [erased, kept]) {
      await asOwner(
        ownerUrl,
        `insert into planning.exercise_changes (athlete_id, workout_id, date, base, edits, changed, training_load, changed_at)
         values ($1, gen_random_uuid(), current_date, 'base', '[]', '[]', 30, now())`,
        [athleteId]
      )
      await asOwner(
        ownerUrl,
        `insert into planning.exercise_marks (athlete_id, hevy_template_id, mark, title, type, primary_muscle_group, equipment, marked_at)
         values ($1, 'D04AC939', 'avoid', 'Squat (Barbell)', 'weight_reps', 'quadriceps', 'barbell', now())`,
        [athleteId]
      )
    }
    // How hard one Activity felt, as rateEffort keeps it; activity-measures.integration.spec.ts rates one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into training.perceived_efforts (activity_id, athlete_id, effort)
         select id, athlete_id, 6 from training.activities where athlete_id = $1 limit 1`,
        [athleteId]
      )
    // A question asked about an Activity and answered; activity-questions.integration.spec.ts asks one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into training.activity_questions (activity_id, athlete_id, reasons, expires_on, answer, answered_at)
         select id, athlete_id, '{cut-short}', current_date, 'on-purpose', now() from training.activities where athlete_id = $1 limit 1`,
        [athleteId]
      )
    // A Check-in asked and answered; check-ins.integration.spec.ts asks one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into wellness.check_ins (athlete_id, day, questions, doubts, answers, engine_version, decided_at)
         values ($1, current_date - 1, '["energy"]', '[]', '[{"question":"energy","answer":"worse"}]', '0', now())`,
        [athleteId]
      )
    // A Conversation with the Coach; coach.integration.spec.ts asks it for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into coaching.turns (id, athlete_id, conversation_id, question, outcome)
         values (gen_random_uuid(), $1, gen_random_uuid(), 'Why is Tuesday easy?', 'answered')`,
        [athleteId]
      )
    // A Week judged; kept-weeks.integration.spec.ts judges them for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into planning.kept_weeks (athlete_id, week_of, kept, planned_load, done_load)
         values ($1, date_trunc('week', current_date)::date - 7, true, 200, 180)`,
        [athleteId]
      )
    // An Export Token's fingerprint; export.integration.spec.ts makes one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into athletes.export_tokens (athlete_id, token_hash, created_at, expires_at)
         values ($1, 'fingerprint', now(), now() + interval '90 days')`,
        [athleteId]
      )
    // An Entitlement; revenuecat.integration.spec.ts reads one for real.
    await asOwner(
      ownerUrl,
      'insert into athletes.entitlements (athlete_id) values ($1), ($2)',
      [erased, kept]
    )
    // A pinned Conversation; conversations.integration.spec.ts pins one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into coaching.conversations (id, athlete_id, pinned_at)
         values (gen_random_uuid(), $1, now())`,
        [athleteId]
      )
    // An Insight; threshold-proposals.integration.spec.ts raises one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into coaching.insights (id, athlete_id, kind, subject, reason, raised_on)
         values (gen_random_uuid(), $1, 'low-readiness-mornings', 'readiness', '{"code":"low-mornings-in-a-row","params":{}}', current_date)`,
        [athleteId]
      )
    // A Workout Review read; workout-reviews.integration.spec.ts reads one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into coaching.workout_reviews (activity_id, athlete_id, read_at)
         values (gen_random_uuid(), $1, now())`,
        [athleteId]
      )
    // A support ticket; support-tickets.integration.spec.ts takes in an email for real.
    await asOwner(
      ownerUrl,
      'insert into support.tickets (athlete_id, confirmed, automatic) values ($1, true, false), ($2, true, false)',
      [erased, kept]
    )
    // A raised Spend Cap; spend-cap.integration.spec.ts raises one for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into coaching.spend_cap_raises (athlete_id, month, cap_micros)
         values ($1, '2026-12-01', 15000000)`,
        [athleteId]
      )
    // An operator's look; audit-log.integration.spec.ts opens an Athlete for real.
    for (const athleteId of [erased, kept])
      await asOwner(
        ownerUrl,
        `insert into console.audit_lines (operator, athlete_id, action, reason)
         values ('owner@example.com', $1, 'opened_athlete', 'incident')`,
        [athleteId]
      )
    // A Message Batch the Coach sent and has not deleted yet; prepared-proposals.integration.spec.ts sends them for real.
    const batchOf: Record<string, string> = {}
    for (const athleteId of [erased, kept]) {
      const sent = (await (
        await batchesApi('', {
          method: 'POST',
          body: JSON.stringify({
            requests: [
              {
                custom_id: 'turn',
                params: {
                  model: 'claude-opus-5-5',
                  max_tokens: 1,
                  messages: [{ role: 'user', content: 'Hello' }],
                },
              },
            ],
          }),
        })
      ).json()) as { id: string }
      batchOf[athleteId] = sent.id
      await asOwner(
        ownerUrl,
        `insert into coaching.batches (id, athlete_id, turn_id, call, attempt) values ($1, $2, gen_random_uuid(), 1, 1)`,
        [sent.id, athleteId]
      )
    }
    const erasedHandled = await handledOf(ownerUrl, erased)
    const keptHandled = await handledOf(ownerUrl, kept)
    const before = await rowsOf(ownerUrl, erased, erasedHandled)
    const keptBefore = await rowsOf(ownerUrl, kept, keptHandled)

    const response = await athletes.as('user_erased', '/v1/me', {
      method: 'DELETE',
    })

    expect(response.status).toBe(200)
    expect(ErasedAccount.parse(await response.json())).toEqual({
      status: 'erased',
    })
    // The Athlete had rows in every table, so an empty one after proves its eraser ran.
    expect(Object.entries(before).filter(([, count]) => count === 0)).toEqual(
      []
    )
    expect(
      Object.entries(await rowsOf(ownerUrl, erased, erasedHandled)).filter(
        ([, count]) => count > 0
      )
    ).toEqual([])
    expect(await rowsOf(ownerUrl, kept, keptHandled)).toEqual(keptBefore)
    expect((await tokens()).revoked).toEqual([])
    expect(
      await asOwner(ownerUrl, 'select id from providers.revocations')
    ).toHaveLength(1)
    expect(await athletes.fake('/_fake/clerk/deleted')).toEqual({
      deleted: ['user_erased'],
    })
    expect(await athletes.fake('/_fake/posthog/deleted')).toEqual({
      deleted: [{ distinctId: 'user_erased', withEvents: true }],
    })
    // Anthropic keeps a batch 29 days unless it is deleted.
    expect((await batchesApi(`/${batchOf[erased]}`)).status).toBe(404)
    expect((await batchesApi(`/${batchOf[kept]}`)).status).toBe(200)
  })

  it('deletes their customer at RevenueCat for good, and a later webhook brings nothing back', async () => {
    const revenueCat = async (path: string, body?: unknown) =>
      fetch(`${environment.services.revenuecat?.url}${path}`, {
        headers: { Authorization: `Bearer ${FAKE_REVENUECAT_KEY}` },
        ...(body === undefined
          ? {}
          : { method: 'POST', body: JSON.stringify(body) }),
      })
    const customer = (id: string) =>
      revenueCat(`/v2/projects/${FAKE_REVENUECAT_PROJECT}/customers/${id}`)
    const announce = async (id: string) =>
      (
        await revenueCat('/_fake/revenuecat/webhooks/send', {
          to: `${environment.services.api?.url}/webhooks/revenuecat`,
          id,
        })
      ).json()
    const { id } = Athlete.parse(
      await (await athletes.as('user_subscribed', '/v1/me')).json()
    )
    await revenueCat(`/_fake/revenuecat/subscribers/${id}`, { state: 'active' })

    const response = await athletes.as('user_subscribed', '/v1/me', {
      method: 'DELETE',
    })

    expect(response.status).toBe(200)
    expect(await announce(id)).toMatchObject({ sent: [{ status: 200 }] })
    // The API answers a webhook only once whatever it asks for is recorded.
    expect(
      Object.entries(await rowsOf(ownerUrl, id, [])).filter(
        ([, count]) => count > 0
      )
    ).toEqual([])
    // RevenueCat queues the deletion, so the first read may still find the customer.
    await customer(id)
    expect((await customer(id)).status).toBe(404)
    const again = await revenueCat(
      `/v2/projects/${FAKE_REVENUECAT_PROJECT}/customers`,
      { id }
    )
    expect(again.ok).toBe(false)
  })

  it('waits on no send still on its way, and the hourly sweep deletes the batch it made', async () => {
    await athletes.as('user_sending', '/v1/me')
    const [{ id: athleteId }] = (await asOwner(
      ownerUrl,
      `select id from athletes.athletes where user_id = 'user_sending'`
    )) as [{ id: string }]
    const turnId = uuidv7()
    // Recorded before it was sent ten minutes ago, and Anthropic made the batch, but its answer never came back.
    const sentAt = new Date(Date.now() - 600_000)
    await asOwner(
      ownerUrl,
      `insert into coaching.batches (athlete_id, turn_id, call, attempt, sent_at) values ($1, $2, 1, 1, $3)`,
      [athleteId, turnId, sentAt]
    )
    const made = (await (
      await batchesApi('', {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              custom_id: `${turnId}-1-1`,
              params: {
                model: 'claude-opus-5-5',
                max_tokens: 1,
                messages: [{ role: 'user', content: 'Hello' }],
              },
            },
          ],
        }),
      })
    ).json()) as { id: string }
    await athletes.fake(`/_fake/claude/batches/${made.id}/made`, {
      at: new Date(sentAt.getTime() + 5000).toISOString(),
    })

    const response = await athletes.as('user_sending', '/v1/me', {
      method: 'DELETE',
    })
    await runCron(environment, '0 * * * *')

    expect(response.status).toBe(200)
    expect((await batchesApi(`/${made.id}`)).status).toBe(404)
  })
})
