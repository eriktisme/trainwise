import { startTestEnvironment } from '@evandam93/dev-env'
import type { AuditWhy } from '@repo/contracts'
import { Client } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { SPEND_CAP } from '@/domain/contexts/coaching'
import { connect, type Connection } from '@/domain/db/connection'
import { serviceBinding } from '@/tests/service-binding'
import { agreeTo } from '@/tests/consents'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

const WHY: AuditWhy = { reason: 'incident' }
const LAUNCH_AT = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()

let ownerUrl: string
let api: Connection
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: ['console'],
    settings: { launchAt: LAUNCH_AT, betaTesters: 'everyone before launch' },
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

const spend = (athleteId: string, micros: number, askedAt = 'now()') =>
  asOwner(
    ownerUrl,
    `insert into coaching.turns (id, athlete_id, conversation_id, question, cost_micros, held_micros, asked_at)
     values ($1, $2, $1, 'How do I taper?', $3 - 1000, 1000, ${askedAt})`,
    [uuidv7(), athleteId, micros]
  )

const connection = (athleteId: string, provider: string, lostAt?: string) =>
  asOwner(
    ownerUrl,
    `insert into providers.connections (athlete_id, provider, provider_athlete_id, scope, sealed_access_token, connected_at, lost_at)
     values ($1, $2, 'i1', 'CALENDAR:WRITE', 'sealed', '2026-12-01T08:00:00Z', $3)`,
    [athleteId, provider, lostAt ?? null]
  )

const version = async (athleteId: string, accepted: boolean) => {
  const id = uuidv7()
  await asOwner(
    ownerUrl,
    `insert into planning.season_plan_versions (id, athlete_id, engine_version, engine_input, plan) values ($1, $2, '1', '{}', '{}')`,
    [id, athleteId]
  )
  if (accepted)
    await asOwner(
      ownerUrl,
      'insert into planning.season_plan_approvals (version_id, athlete_id) values ($1, $2)',
      [id, athleteId]
    )
}

/** An Athlete with nothing wrong: the Coach on, Intervals.icu connected and imported, a Workout sent and a plan accepted. */
const healthy = async (userId: string): Promise<string> => {
  const athleteId = await api.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await agreeTo(user.forAthlete(athlete.athleteId), 'coach')
    return athlete.athleteId
  })
  await connection(athleteId, 'intervals.icu')
  await asOwner(
    ownerUrl,
    `insert into providers.imports (athlete_id, provider, connected_at, status) values ($1, 'intervals.icu', now(), 'done')`,
    [athleteId]
  )
  await asOwner(
    ownerUrl,
    `insert into providers.deliveries (athlete_id, provider, key, date, status) values ($1, 'intervals.icu', '2026-12-24/0', '2026-12-24', 'sent')`,
    [athleteId]
  )
  await version(athleteId, true)
  return athleteId
}

const checksOf = async (athleteId: string) => {
  const page = await binding.backend.athlete(
    'owner@example.com',
    WHY,
    athleteId
  )
  if (page === null) throw new Error('No Athlete.')
  return page.checks
}

const outcomes = (checks: Awaited<ReturnType<typeof checksOf>>) =>
  Object.fromEntries(
    Object.entries(checks).map(([check, { outcome }]) => [check, outcome])
  )

const ALL_PASS = {
  coach: 'pass',
  activities: 'pass',
  delivery: 'pass',
  plan: 'pass',
  access: 'pass',
}

describe("the checks on an Athlete's page", () => {
  it("fail the Coach at the Spend Cap, counting this month in UTC and nobody else's spend", async () => {
    const capped = await healthy('user_capped')
    const under = await healthy('user_under')
    await spend(capped, SPEND_CAP)
    await spend(under, SPEND_CAP - 1)
    await spend(
      under,
      SPEND_CAP,
      `date_trunc('month', now(), 'UTC') - interval '1 second'`
    )
    const now = new Date()

    const checks = await checksOf(capped)

    expect(outcomes(checks)).toEqual({ ...ALL_PASS, coach: 'fail' })
    expect(checks.coach).toEqual({
      outcome: 'fail',
      on: true,
      withoutAccess: false,
      spentMicros: SPEND_CAP,
      capMicros: SPEND_CAP,
      resetsOn: new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
      )
        .toISOString()
        .slice(0, 10),
    })
    expect(outcomes(await checksOf(under))).toEqual(ALL_PASS)
  })

  it('fail on a lost Connection, naming it and when, and on what follows from it', async () => {
    const athleteId = await healthy('user_lost')
    await connection(athleteId, 'hevy', '2026-12-20T14:02:00Z')

    const hevy = await checksOf(athleteId)
    await asOwner(
      ownerUrl,
      `update providers.connections set lost_at = now() where athlete_id = $1`,
      [athleteId]
    )

    expect(outcomes(hevy)).toEqual({
      ...ALL_PASS,
      activities: 'fail',
      delivery: 'fail',
    })
    expect(hevy.activities).toMatchObject({
      connections: [
        { provider: 'intervals.icu', lostAt: null },
        { provider: 'hevy', lostAt: '2026-12-20T14:02:00.000Z' },
      ],
    })
    expect(outcomes(await checksOf(athleteId))).toEqual({
      ...ALL_PASS,
      activities: 'fail',
      delivery: 'fail',
    })
  })

  it('fail on a Delivery that never finished and a Draft that waits, and leave an Import still running open', async () => {
    const athleteId = await healthy('user_waiting')
    await version(athleteId, false)
    await asOwner(
      ownerUrl,
      `update providers.deliveries set status = 'sending', updated_at = now() - interval '3 minutes' where athlete_id = $1`,
      [athleteId]
    )
    await asOwner(
      ownerUrl,
      `update providers.imports set status = 'running' where athlete_id = $1`,
      [athleteId]
    )

    const checks = await checksOf(athleteId)

    expect(outcomes(checks)).toEqual({
      ...ALL_PASS,
      activities: 'could not check',
      delivery: 'fail',
      plan: 'fail',
    })
    expect(checks.delivery).toMatchObject({
      providers: [{ deliveries: [{ status: 'stopped' }] }],
    })
  })

  it('fail Delivery on strength that never reached Hevy, naming it, though every run and ride was sent', async () => {
    const athleteId = await healthy('user_strength')
    await connection(athleteId, 'hevy')
    const silent = await checksOf(athleteId)
    await asOwner(
      ownerUrl,
      `insert into providers.deliveries (athlete_id, provider, key, date, status, failure) values ($1, 'hevy', '2026-12-25/0', '2026-12-25', 'failed', 'routine limit')`,
      [athleteId]
    )

    const checks = await checksOf(athleteId)

    expect(silent.delivery).toEqual({
      outcome: 'could not check',
      why: 'nothing sent to hevy',
    })
    expect(outcomes(checks)).toEqual({ ...ALL_PASS, delivery: 'fail' })
    expect(checks.delivery).toMatchObject({
      providers: [
        { provider: 'intervals.icu', deliveries: [{ wrong: false }] },
        {
          provider: 'hevy',
          deliveries: [{ wrong: true, failure: 'routine limit' }],
        },
      ],
    })
  })

  it('pass access free until launch, and fail it with the Coach for who joined later and whose subscription ended', async () => {
    const free = await checksOf(await healthy('user_free'))
    const ended = await healthy('user_ended')
    await asOwner(
      ownerUrl,
      `update athletes.athletes set created_at = $2::timestamptz + interval '1 day' where id = $1`,
      [ended, LAUNCH_AT]
    )
    await asOwner(
      ownerUrl,
      `insert into athletes.entitlements (athlete_id, active, ends_at, store, read_at) values ($1, false, '2026-12-20T14:02:00Z', 'app store', now())`,
      [ended]
    )

    const checks = await checksOf(ended)

    expect(free.access).toEqual({
      outcome: 'pass',
      kind: 'granted',
      store: null,
      endsAt: LAUNCH_AT,
      renews: false,
      renewalDue: false,
    })
    expect(outcomes(checks)).toEqual({
      ...ALL_PASS,
      coach: 'fail',
      access: 'fail',
    })
    expect(checks.access).toMatchObject({
      store: 'app store',
      endsAt: '2026-12-20T14:02:00.000Z',
    })
  })

  it('pass access whose end has just passed, and say its renewal is due', async () => {
    const athleteId = await healthy('user_renewing')
    await asOwner(
      ownerUrl,
      `insert into athletes.entitlements (athlete_id, active, ends_at, kind, store, renews, read_at) values ($1, true, now() - interval '10 minutes', 'paid', 'app store', true, now())`,
      [athleteId]
    )

    expect((await checksOf(athleteId)).access).toMatchObject({
      outcome: 'pass',
      kind: 'paid',
      renewalDue: true,
    })
  })

  it('answer without one that times out and one that breaks, and the look keeps its line', async () => {
    const athleteId = await healthy('user_slow')
    const blocking = new Client({ connectionString: ownerUrl })
    blocking.on('error', () => {})
    await blocking.connect()
    try {
      // Lets go by itself, so a check with no limit answers late and fails the test rather than hanging it.
      await blocking.query("set idle_in_transaction_session_timeout = '3s'")
      await blocking.query('begin')
      await blocking.query('lock table coaching.turns in access exclusive mode')
      await asOwner(
        ownerUrl,
        'revoke select (lost_at) on providers.connections from trainwise_console'
      )

      expect(await checksOf(athleteId)).toMatchObject({
        coach: { outcome: 'could not check', why: 'timed out' },
        activities: { outcome: 'could not check', why: 'failed' },
        delivery: { outcome: 'could not check', why: 'failed' },
        plan: { outcome: 'pass' },
      })
    } finally {
      await blocking.end()
      await asOwner(
        ownerUrl,
        'grant select (lost_at) on providers.connections to trainwise_console'
      )
    }
    expect(
      await asOwner(
        ownerUrl,
        'select action from console.audit_lines where athlete_id = $1',
        [athleteId]
      )
    ).toEqual([{ action: 'opened_athlete' }])
  })
})
