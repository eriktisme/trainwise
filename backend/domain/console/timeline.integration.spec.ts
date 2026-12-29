import { startTestEnvironment } from '@evandam93/dev-env'
import type { TimelineEvent } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { keepTimeZone, signIn } from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type ConsoleConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { MOST_EVENTS, openTimelineTab } from './timeline'

const OPERATOR = 'owner@example.com'

let ownerUrl: string
let api: Connection
let operators: ConsoleConnection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', { with: [] })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
  operators = await connect(database.consoleUrl, { login: 'console' })
})

afterAll(async () => {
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

/** One of everything the Timeline lists, a day apart from 1 December, and health data beside it. */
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
  await insert('planning.pain_reports', {
    id: uuidv7(),
    athlete_id: athleteId,
    reported_on: '2026-12-06',
    area: 'knee',
    severity: 'severe',
    changes_movement: true,
    reported_at: '2026-12-06T07:00:00Z',
  })
  await insert('athletes.interruptions', {
    id: uuidv7(),
    athlete_id: athleteId,
    type: 'injury',
    starts_on: '2026-12-06',
  })
}

const without = ({ at: _at, day: _day, ...what }: TimelineEvent) => what

describe('the Timeline tab', () => {
  it('lists what happened to one Athlete, newest first, and leaves out health data', async () => {
    const athleteId = await signUp('user_timeline')
    await eventful(athleteId)
    await eventful(await signUp('user_somebody_else'))

    const { events, timeZone } = await timelineOf(athleteId)

    expect(timeZone).toBe('Europe/Amsterdam')
    expect(events.all.more).toBe(false)
    expect(
      events.all.rows.map((event) => [event.at.slice(0, 10), without(event)])
    ).toEqual([
      [
        // The database's own clock, which is today.
        expect.any(String),
        {
          kind: 'support',
          operator: OPERATOR,
          action: 'opened_timeline_tab',
          reason: 'answering_ticket',
          ticketNumber: 7,
        },
      ],
      ['2026-12-11', { kind: 'subscription', became: 'ended' }],
      [
        '2026-12-10',
        { kind: 'connection', provider: 'intervals.icu', became: 'lost' },
      ],
      [
        '2026-12-09',
        {
          kind: 'delivery',
          provider: 'intervals.icu',
          date: '2026-12-12',
          goalEvent: false,
          status: 'failed',
          failure: 'unreachable',
          wrong: true,
        },
      ],
      ['2026-12-08', { kind: 'plan', of: 'proposal', became: 'declined' }],
      // Withdrawn an hour later, which nothing here says, since why can be health data.
      ['2026-12-07', { kind: 'plan', of: 'proposal', became: 'drafted' }],
      ['2026-12-06', { kind: 'plan', of: 'proposal', became: 'drafted' }],
      ['2026-12-05', { kind: 'coach', costMicros: 31_000, heldMicros: 0 }],
      ['2026-12-04', { kind: 'plan', of: 'first plan', became: 'accepted' }],
      ['2026-12-03', { kind: 'plan', of: 'first plan', became: 'drafted' }],
      [
        '2026-12-02',
        {
          kind: 'activity',
          date: '2026-11-30',
          sport: 'running',
          unmatched: true,
        },
      ],
      [
        '2026-12-01',
        { kind: 'connection', provider: 'intervals.icu', became: 'made' },
      ],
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
      [athleteId, MOST_EVENTS]
    )

    const { events } = await timelineOf(athleteId)

    expect(events.all.more).toBe(true)
    expect(events.all.rows.map(({ kind }) => kind)).toEqual([
      'support',
      'plan',
      ...Array.from({ length: MOST_EVENTS - 2 }, () => 'coach'),
    ])
    expect(events.coach.more).toBe(true)
    expect(events.plan.more).toBe(true)
    expect(events.plan.rows).toHaveLength(MOST_EVENTS)
    expect(events.plan.rows[0]).toMatchObject({
      became: 'declined',
      at: '2026-12-20T08:00:00.000Z',
    })
    expect(events.support).toMatchObject({ more: false })
  })
})
