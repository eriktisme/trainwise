import { startTestEnvironment } from '@evandam93/dev-env'
import type { AuditWhy } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { serviceBinding } from '@/tests/service-binding'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { MOST_ROWS } from './bounded'

const OPERATOR = 'owner@example.com'
const WHY: AuditWhy = { reason: 'answering_ticket', ticketNumber: 7 }

let ownerUrl: string
let api: Connection
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: ['console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
  binding = await serviceBinding('Console')
})

afterAll(async () => {
  await binding.dispose()
  await api.close()
})

/** An Athlete whose Intervals.icu Connection works and whose history is in. */
const connected = async (userId: string): Promise<string> => {
  const { athleteId } = await api.asUser(userId, signIn)
  await asOwner(
    ownerUrl,
    `insert into providers.connections (athlete_id, provider, provider_athlete_id, scope, sealed_access_token, connected_at)
     values ($1, 'intervals.icu', 'i-secret', 'CALENDAR:WRITE', 'sealed-secret', '2026-12-01T08:00:00Z')`,
    [athleteId]
  )
  await asOwner(
    ownerUrl,
    `insert into providers.imports (athlete_id, provider, connected_at, status) values ($1, 'intervals.icu', now(), 'done')`,
    [athleteId]
  )
  return athleteId
}

const activity = async (
  athleteId: string,
  startedAt: string,
  match?: { status: string; workoutDate?: string }
) => {
  const id = uuidv7()
  await asOwner(
    ownerUrl,
    `insert into training.activities (id, athlete_id, sport, name, started_at, duration_seconds, average_heart_rate, training_load, provider, provider_activity_id, created_at)
     values ($1::uuid, $2, 'running', 'Sore knee secret', $3, 3600, 171, 50, 'intervals.icu', $1::text, '2026-12-20T10:00:00Z')`,
    [id, athleteId, startedAt]
  )
  if (match !== undefined)
    await asOwner(
      ownerUrl,
      `insert into training.activity_matches (activity_id, athlete_id, status, workout_id, workout_date) values ($1, $2, $3, $4, $5)`,
      [
        id,
        athleteId,
        match.status,
        match.workoutDate === undefined ? null : uuidv7(),
        match.workoutDate ?? null,
      ]
    )
  return id
}

const delivery = (
  athleteId: string,
  provider: string,
  key: string,
  status: string,
  failure: string | null = null
) =>
  asOwner(
    ownerUrl,
    `insert into providers.deliveries (athlete_id, provider, key, date, status, failure, content, updated_at)
     values ($1, $2, $3, $4, $5, $6, 'content-secret', now())`,
    [athleteId, provider, key, key.slice(0, 10), status, failure]
  )

const open = async (athleteId: string) => {
  const tab = await binding.backend.deliveryOf(OPERATOR, WHY, athleteId)
  if (tab === null) throw new Error('No Athlete.')
  return tab
}

describe('the Activities and Delivery tab', () => {
  it('shows an Unmatched Activity and a failed Delivery, nothing private, under one line', async () => {
    const athleteId = await connected('user_tab')
    const other = await connected('user_other')
    await activity(other, '2026-12-21T07:00:00Z')
    const matched = await activity(athleteId, '2026-12-18T07:00:00Z', {
      status: 'matched',
      workoutDate: '2026-12-17',
    })
    const unmatched = await activity(athleteId, '2026-12-19T07:00:00Z', {
      status: 'unmatched',
    })
    await delivery(athleteId, 'intervals.icu', '2026-12-24/0', 'sent')
    await delivery(
      athleteId,
      'intervals.icu',
      '2026-12-26/0',
      'failed',
      'unreachable'
    )

    const tab = await open(athleteId)

    expect(tab).toMatchObject({
      providers: [
        {
          provider: 'intervals.icu',
          connection: { connectedAt: '2026-12-01T08:00:00.000Z', lostAt: null },
          newActivityAt: '2026-12-20T10:00:00.000Z',
        },
        { provider: 'hevy', connection: null, newActivityAt: null },
      ],
      imported: 'done',
      activities: {
        rows: [
          { id: unmatched, date: '2026-12-19', match: { status: 'unmatched' } },
          {
            id: matched,
            match: { status: 'matched', workoutDate: '2026-12-17' },
          },
        ],
        more: false,
      },
      toIntervals: {
        rows: [
          { date: '2026-12-26', status: 'failed', failure: 'unreachable' },
          { date: '2026-12-24', status: 'sent', wrong: false },
        ],
        more: false,
      },
    })
    expect(tab.activities.rows).toHaveLength(2)
    // As a JSON value, since a random ID may hold the same digits.
    expect(JSON.stringify(tab)).not.toMatch(/secret|:171[,}\]]/)
    expect(
      await asOwner(
        ownerUrl,
        'select operator, action, reason, ticket_number from console.audit_lines where athlete_id = $1',
        [athleteId]
      )
    ).toEqual([
      {
        operator: OPERATOR,
        action: 'opened_delivery_tab',
        reason: 'answering_ticket',
        ticket_number: 7,
      },
    ])
  })

  it('agrees with the check on Delivery, to Intervals.icu and to Hevy', async () => {
    const athleteId = await connected('user_agrees')
    await asOwner(
      ownerUrl,
      `insert into providers.connections (athlete_id, provider, provider_athlete_id, scope, sealed_access_token, connected_at)
       values ($1, 'hevy', 'h1', 'read-workout', 'sealed', now())`,
      [athleteId]
    )
    const agree = async () => {
      const page = await binding.backend.athlete(OPERATOR, WHY, athleteId)
      const { toIntervals, toHevy } = await open(athleteId)
      return {
        check: page?.checks.delivery.outcome,
        intervals: toIntervals.rows.map(({ wrong }) => wrong),
        hevy: toHevy.rows.map(({ wrong }) => wrong),
      }
    }
    const setTo = (provider: string, set: string) =>
      asOwner(
        ownerUrl,
        `update providers.deliveries set ${set} where athlete_id = $1 and provider = $2`,
        [athleteId, provider]
      )
    await delivery(athleteId, 'hevy', '2026-12-24/strength-0', 'sent')
    await delivery(
      athleteId,
      'intervals.icu',
      `2026-12-27/race-${uuidv7()}`,
      'sending'
    )

    expect(await agree()).toEqual({
      check: 'pass',
      intervals: [false],
      hevy: [false],
    })
    await setTo('hevy', `status = 'failed', failure = 'routine limit'`)
    expect(await agree()).toEqual({
      check: 'fail',
      intervals: [false],
      hevy: [true],
    })
    await setTo('hevy', `status = 'sent', failure = null`)
    await setTo('intervals.icu', `updated_at = now() - interval '3 minutes'`)
    expect(await agree()).toEqual({
      check: 'fail',
      intervals: [true],
      hevy: [false],
    })
    expect((await open(athleteId)).toIntervals.rows).toMatchObject([
      { status: 'stopped', goalEvent: true },
    ])
  })

  it('says when more is stored than it lists, and never cuts off what went wrong', async () => {
    const athleteId = await connected('user_many')
    // One a day from 1 November, the last of them failed.
    const days = 'generate_series(0, $2::int) as n'
    await asOwner(
      ownerUrl,
      `insert into training.activities (id, athlete_id, sport, name, started_at, duration_seconds, training_load)
       select gen_random_uuid(), $1, 'running', '', timestamptz '2026-11-01T07:00:00Z' + n * interval '1 day', 3600, 50 from ${days}`,
      [athleteId, MOST_ROWS]
    )
    await asOwner(
      ownerUrl,
      `insert into providers.deliveries (athlete_id, provider, key, date, status)
       select $1, 'intervals.icu', date '2026-11-01' + n || '/0', date '2026-11-01' + n,
         (case when n = $2 then 'failed' else 'sent' end)::providers.delivery_status from ${days}`,
      [athleteId, MOST_ROWS]
    )

    const { activities, toIntervals } = await open(athleteId)

    expect(activities).toMatchObject({ more: true })
    expect(activities.rows).toHaveLength(MOST_ROWS)
    expect(activities.rows[0]).toMatchObject({
      date: '2026-12-01',
      match: null,
    })
    expect(toIntervals.more).toBe(true)
    expect(toIntervals.rows[0]).toMatchObject({
      date: '2026-12-01',
      wrong: true,
    })
  })
})
