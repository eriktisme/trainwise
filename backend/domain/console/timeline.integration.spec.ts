import { startTestEnvironment } from '@evandam93/dev-env'
import type { TimelineEvent } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  type EntitlementRead,
  keepTimeZone,
  signIn,
  storeEntitlement,
} from '@/domain/contexts/athletes'
import {
  actForUser,
  connect,
  type Connection,
  type ConsoleConnection,
  type JobsConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { MOST_EVENTS, openTimelineTab } from './timeline'

const OPERATOR = 'owner@example.com'

let ownerUrl: string
let api: Connection
let operators: ConsoleConnection
let jobs: JobsConnection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', { with: [] })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
  operators = await connect(database.consoleUrl, { login: 'console' })
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(async () => {
  await jobs.close()
  await operators.close()
  await api.close()
})

const signUp = (userId: string, timeZone = 'Europe/Amsterdam') =>
  api.asUser(userId, async (user) => {
    const { athleteId } = await signIn(user)
    await keepTimeZone(user.forAthlete(athleteId), timeZone)
    return athleteId
  })

const timelineOf = async (athleteId: string) => {
  const tab = await openTimelineTab(
    operators,
    OPERATOR,
    { reason: 'answering_ticket', ticketNumber: 7 },
    athleteId
  )
  if (tab === null) throw new Error('No Athlete.')
  return tab
}

const insert = (table: string, row: Readonly<Record<string, unknown>>) => {
  const columns = Object.keys(row)
  return asOwner(
    ownerUrl,
    `insert into ${table} (${columns.join(', ')}) values (${columns.map((_, index) => `$${index + 1}`).join(', ')})`,
    Object.values(row)
  )
}

const turn = (athleteId: string, askedAt: string, costMicros = 0) =>
  insert('coaching.turns', {
    id: uuidv7(),
    athlete_id: athleteId,
    conversation_id: uuidv7(),
    asked_at: askedAt,
    question: 'My knee is a secret',
    answer: 'Rest the knee, a secret',
    cost_micros: costMicros,
  })

const version = async (athleteId: string, draftedAt: string) => {
  const id = uuidv7()
  await insert('planning.season_plan_versions', {
    id,
    athlete_id: athleteId,
    engine_version: '1.0.0',
    engine_input: '{"secret": "injury"}',
    plan: '{"secret": "injury"}',
    drafted_at: draftedAt,
  })
  return id
}

const proposal = async (
  athleteId: string,
  against: string,
  draftedAt: string,
  answer?: { readonly is: 'declined' | 'withdrawn'; readonly at: string }
) => {
  const id = uuidv7()
  await insert('planning.proposals', {
    id,
    athlete_id: athleteId,
    drafted_against_id: against,
    engine_version: '1.0.0',
    engine_input: '{"secret": "injury"}',
    changes: '[]',
    reasons: '[{"code": "pain-eased", "params": {"area": "knee"}}]',
    drafted_at: draftedAt,
  })
  if (answer !== undefined)
    await insert('planning.proposal_answers', {
      proposal_id: id,
      athlete_id: athleteId,
      answer: answer.is,
      answered_at: answer.at,
    })
}

/** One of everything the Timeline lists, a day apart from 1 December, with health data in the columns beside it. */
const eventful = async (athleteId: string) => {
  await insert('providers.connections', {
    athlete_id: athleteId,
    provider: 'intervals.icu',
    provider_athlete_id: 'i-secret',
    scope: 'CALENDAR:WRITE',
    sealed_access_token: 'sealed-secret',
    connected_at: '2026-12-01T08:00:00Z',
    lost_at: '2026-12-10T08:00:00Z',
  })
  const activityId = uuidv7()
  await insert('training.activities', {
    id: activityId,
    athlete_id: athleteId,
    sport: 'running',
    name: 'Sore knee secret',
    started_at: '2026-11-30T07:00:00Z',
    duration_seconds: 3600,
    average_heart_rate: 171,
    training_load: 50,
    created_at: '2026-12-02T08:00:00Z',
  })
  await insert('training.activity_matches', {
    activity_id: activityId,
    athlete_id: athleteId,
    status: 'unmatched',
  })
  const planId = await version(athleteId, '2026-12-03T08:00:00Z')
  await insert('planning.season_plan_approvals', {
    version_id: planId,
    athlete_id: athleteId,
    approved_at: '2026-12-04T08:00:00Z',
  })
  await turn(athleteId, '2026-12-05T08:00:00Z', 31_000)
  await proposal(athleteId, planId, '2026-12-06T08:00:00Z', {
    is: 'declined',
    at: '2026-12-08T08:00:00Z',
  })
  await proposal(athleteId, planId, '2026-12-07T08:00:00Z', {
    is: 'withdrawn',
    at: '2026-12-07T09:00:00Z',
  })
  await insert('providers.deliveries', {
    athlete_id: athleteId,
    provider: 'intervals.icu',
    key: '2026-12-12/0',
    date: '2026-12-12',
    status: 'failed',
    failure: 'unreachable',
    content: 'content-secret',
    updated_at: '2026-12-09T08:00:00Z',
  })
  await insert('athletes.entitlements', {
    athlete_id: athleteId,
    active: false,
    ends_at: '2026-12-11T08:00:00Z',
    product_id: 'product-secret',
  })
}

/** The day in UTC and everything it says, on one line. */
const line = ({ at, day: _day, ...what }: TimelineEvent) =>
  [at.slice(0, 10), ...Object.values(what)].join(' ')

describe('the Timeline tab', () => {
  it('lists what happened to one Athlete, newest first, and leaves out health data', async () => {
    const athleteId = await signUp('user_timeline')
    await eventful(athleteId)
    await eventful(await signUp('user_somebody_else'))

    const { events, timeZone } = await timelineOf(athleteId)

    expect(timeZone).toBe('Europe/Amsterdam')
    expect(events.all.more).toBe(false)
    const [look, ...before] = events.all.rows.map(line)
    expect(look).toContain(
      `support ${OPERATOR} opened_timeline_tab answering_ticket 7`
    )
    // The second Proposal was withdrawn, which nothing here says, since why can be health data.
    expect(before).toEqual([
      '2026-12-11 subscription access ended false',
      '2026-12-10 connection intervals.icu lost',
      '2026-12-09 delivery intervals.icu 2026-12-12 failed unreachable false true',
      '2026-12-08 plan proposal declined',
      '2026-12-07 plan proposal drafted',
      '2026-12-06 plan proposal drafted',
      '2026-12-05 coach 31000 0',
      '2026-12-04 plan first plan accepted',
      '2026-12-03 plan first plan drafted',
      '2026-12-02 activity 2026-11-30 running true',
      '2026-12-01 connection intervals.icu made',
    ])
    expect(JSON.stringify(events)).not.toMatch(/secret|knee|injury|pain/i)
    expect(events.plan.rows).toHaveLength(5)
  })

  it("puts an event under the Athlete's own day, also the day the clocks go back", async () => {
    const athleteId = await signUp('user_clocks')
    // 25 October 2026 lasts 25 hours in Amsterdam, from 22:00 UTC the day before to 23:00 UTC.
    await turn(athleteId, '2026-10-24T21:59:00Z')
    await turn(athleteId, '2026-10-24T22:00:00Z')
    await turn(athleteId, '2026-10-25T22:59:00Z')
    await turn(athleteId, '2026-10-25T23:00:00Z')

    const { events } = await timelineOf(athleteId)

    expect(events.coach.rows.map(({ day }) => day)).toEqual([
      '2026-10-26',
      '2026-10-25',
      '2026-10-25',
      '2026-10-24',
    ])
  })

  it('leaves no gap when a kind has more than it lists, and still reaches further back by kind', async () => {
    const athleteId = await signUp('user_busy')
    const planId = await version(athleteId, '2026-01-01T08:00:00Z')
    // Drafted before all the others and answered after them.
    await proposal(athleteId, planId, '2026-01-02T08:00:00Z', {
      is: 'declined',
      at: '2026-12-20T08:00:00Z',
    })
    await asOwner(
      ownerUrl,
      `insert into planning.proposals (id, athlete_id, drafted_against_id, engine_version, engine_input, changes, reasons, drafted_at)
       select gen_random_uuid(), $1, $2, '1.0.0', '{}', '[]', '[]', timestamptz '2026-02-01T08:00:00Z' + n * interval '1 day' from generate_series(0, $3::int) as n`,
      [athleteId, planId, MOST_EVENTS]
    )
    await asOwner(
      ownerUrl,
      `insert into planning.proposal_answers (proposal_id, athlete_id, answer, answered_at)
       select id, athlete_id, 'declined', drafted_at + interval '1 hour' from planning.proposals
       where athlete_id = $1 and drafted_at > '2026-01-31'`,
      [athleteId]
    )
    await asOwner(
      ownerUrl,
      `insert into coaching.turns (id, athlete_id, conversation_id, question, asked_at)
       select gen_random_uuid(), $1, gen_random_uuid(), '', timestamptz '2026-12-01T08:00:00Z' + n * interval '1 minute' from generate_series(0, $2::int) as n`,
      [athleteId, MOST_EVENTS + 1]
    )
    // Stored in the opposite order to the days they were done, as an Import does.
    await asOwner(
      ownerUrl,
      `insert into training.activities (id, athlete_id, sport, name, duration_seconds, training_load, started_at, created_at)
       select gen_random_uuid(), $1, 'running', '', 3600, 50, timestamptz '2026-05-31T08:00:00Z' - n * interval '1 day', timestamptz '2026-06-01T08:00:00Z' + n * interval '1 minute' from generate_series(0, $2::int) as n`,
      [athleteId, MOST_EVENTS + 1]
    )
    await asOwner(
      ownerUrl,
      `insert into console.audit_lines (athlete_id, operator, action, reason, at)
       select $1, $2, 'opened_athlete', 'incident', timestamptz '2026-07-01T08:00:00Z' + n * interval '1 minute' from generate_series(0, $3::int) as n`,
      [athleteId, OPERATOR, MOST_EVENTS]
    )

    const { events } = await timelineOf(athleteId)

    expect(events.all.more).toBe(true)
    expect(events.all.rows.map(({ kind }) => kind)).toEqual([
      'support',
      'plan',
      ...Array.from({ length: MOST_EVENTS - 2 }, () => 'coach'),
    ])
    const { plan, coach, activity, support } = events
    expect([plan, coach, activity, support]).toMatchObject(
      Array.from({ length: 4 }, () => ({ more: true }))
    )
    expect(plan.rows.slice(0, 3).map(line)).toEqual([
      '2026-12-20 plan proposal declined',
      '2026-05-12 plan proposal declined',
      '2026-05-12 plan proposal drafted',
    ])
    expect(coach.rows[0]?.at).toBe('2026-12-01T09:41:00.000Z')
    expect(activity.rows[0]?.at).toBe('2026-06-01T09:41:00.000Z')
    expect(support.rows[1]?.at).toBe('2026-07-01T09:40:00.000Z')
  })

  it('lists the history of the account at the time of each event, and nothing twice that also stands today', async () => {
    const athleteId = await signUp('user_with_history')
    const hevy = { athlete_id: athleteId, provider: 'hevy' }
    // The sign-in and the end were told of late, and the renewal's own time never.
    await asOwner(
      ownerUrl,
      `insert into athletes.account_history (athlete_id, kind, happened_at, recorded_at, provider, failure, delivery_date)
       select $1, kind, happened + interval '8 hours', recorded + interval '8 hours', provider, failure, day from (values
         ('signed in', timestamptz '2026-12-01Z', timestamptz '2026-12-08Z', null, null, null::date),
         ('connection made', '2026-12-02Z', '2026-12-02Z', 'hevy', null, null),
         ('connection removed', '2026-12-03Z', '2026-12-03Z', 'hevy', null, null),
         ('connection made', '2026-12-04Z', '2026-12-04Z', 'hevy', null, null),
         ('subscription renewal off', null, '2026-12-05Z', null, null, null),
         ('delivery failed', '2026-12-06Z', '2026-12-06Z', 'hevy', 'unreachable', '2026-12-09'),
         ('delivery sent', '2026-12-07Z', '2026-12-07Z', 'hevy', null, '2026-12-09'),
         ('subscription ended', '2026-12-08Z', '2026-12-09Z', null, null, null)
       ) as h (kind, happened, recorded, provider, failure, day)`,
      [athleteId]
    )
    // What stands today: all of it in the history, but for that day's other Workout, sent before it began.
    await insert('providers.connections', {
      ...hevy,
      provider_athlete_id: 'h-secret',
      scope: '',
      sealed_access_token: 'sealed-secret',
      connected_at: '2026-12-04T08:00:00Z',
    })
    for (const [key, date, updated_at] of [
      ['known', '2026-12-09', '2026-12-07T08:00:00Z'],
      ['before', '2026-12-09', '2026-11-30T08:00:00Z'],
    ])
      await insert('providers.deliveries', {
        ...hevy,
        key,
        date,
        status: 'sent',
        updated_at,
      })
    await insert('athletes.entitlements', {
      athlete_id: athleteId,
      active: false,
      ends_at: '2026-12-08T08:00:00Z',
    })

    const { rows } = (await timelineOf(athleteId)).events.all

    expect(rows.slice(1).map(line)).toEqual([
      '2026-12-08 subscription ended false',
      '2026-12-07 delivery hevy 2026-12-09  sent  false',
      '2026-12-06 delivery hevy 2026-12-09  failed unreachable true',
      // Listed when TrainWise learned of it, and saying so.
      '2026-12-05 subscription renewal off true',
      '2026-12-04 connection hevy made',
      '2026-12-03 connection hevy removed',
      '2026-12-02 connection hevy made',
      '2026-12-01 sign-in',
      '2026-11-30 delivery hevy 2026-12-09 sent  false false',
    ])
  })

  it('counts access that ran out and was not read again since, once a renewal had its hour', async () => {
    const athleteId = await signUp('user_ran_out')
    const endedAgo = async (ago: string, store: string | null) => {
      await asOwner(
        ownerUrl,
        `insert into athletes.entitlements (athlete_id, active, ends_at, store) values ($1, true, now() - $2::interval, $3)
         on conflict (athlete_id) do update set ends_at = excluded.ends_at, store = excluded.store`,
        [athleteId, ago, store]
      )
      return (await timelineOf(athleteId)).events.subscription.rows.length
    }

    expect(await endedAgo('59 minutes', 'app store')).toBe(0)
    expect(await endedAgo('61 minutes', 'app store')).toBe(1)
    // Granted, so no store has a renewal on its way.
    expect(await endedAgo('1 minute', null)).toBe(1)
  })

  it('lists a refund once, when TrainWise learned of it', async () => {
    const athleteId = await signUp('user_refunded')
    const boughtAt = new Date('2026-12-01T08:00:00Z')
    const learnedAt = new Date('2026-12-08T08:00:00Z')
    const paid: EntitlementRead = {
      active: true,
      endsAt: new Date('2027-01-01T08:00:00Z'),
      periodStartsAt: boughtAt,
      storePeriodEndsAt: new Date('2027-01-01T08:00:00Z'),
      kind: 'paid',
      productId: 'prodmonthly',
      billing: 'monthly',
      store: 'app store',
      renews: true,
      onTrial: false,
      sandbox: false,
    }
    const store = (read: EntitlementRead, readAt: Date) =>
      jobs[actForUser]('user_refunded', async (user) =>
        storeEntitlement(await signIn(user), read, readAt)
      )
    await store(paid, boughtAt)
    await store(
      { ...paid, active: false, endsAt: learnedAt, kind: null, renews: false },
      learnedAt
    )

    const { subscription } = (await timelineOf(athleteId)).events

    expect(subscription.rows.map(line)).toEqual([
      '2026-12-08 subscription ended true',
      '2026-12-01 subscription started false',
    ])
  })
})
