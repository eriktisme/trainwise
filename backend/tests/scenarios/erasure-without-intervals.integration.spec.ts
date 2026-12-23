import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { rowsOf } from '@/tests/erasure'
import { FAKE_ATHLETE } from '@/tests/fake-intervals/app'
import { importing } from '@/tests/importing'
import { asOwner, leaseFreed, runCron } from '@/tests/jobs'
import { inDays } from '@/tests/season-plans'
import { localSentry } from '@/tests/sentry'

const HOURLY = '0 * * * *'

const clerk = await localClerk()
const sentry = await localSentry()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      sentryDsn: sentry.dsn,
    },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 1 })
})

afterAll(async () => {
  await sentry.close()
})

const tokens = async () =>
  (await athletes.fake('/_fake/tokens')) as {
    issued: string[]
    revoked: string[]
  }

const eventsOf = async (athleteId: string) =>
  (
    (await athletes.fake('/_fake/events')) as {
      events: { external_id: string }[]
    }
  ).events.filter((event) => event.external_id.includes(athleteId))

const kept = () => asOwner(ownerUrl, 'select * from providers.revocations')

// Connected, with one Workout of a day to come on their calendar; workouts-to-watch.integration.spec.ts sends them for real.
const withWorkoutSent = async (userId: string) => {
  const connection = await athletes.connectAs(userId)
  await athletes.importEnded(connection)
  await leaseFreed(ownerUrl, connection.athleteId)
  const token = (await tokens()).issued.at(-1) ?? ''
  const key = `${inDays(3)}/0`
  await fetch(
    `${environment.services.intervals?.url}/api/v1/athlete/${FAKE_ATHLETE.id}/events/bulk?upsert=true`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify([
        {
          external_id: `trainwise:${connection.athleteId}:${key}`,
          start_date_local: `${inDays(3)}T00:00:00`,
        },
      ]),
    }
  )
  await asOwner(
    ownerUrl,
    `insert into providers.deliveries (athlete_id, provider, key, date, status) values ($1, 'intervals.icu', $2, $3, 'sent')`,
    [connection.athleteId, key, inDays(3)]
  )
  return { athleteId: connection.athleteId, token }
}

/** Erases while Intervals.icu answers nothing, and answers what the API said. */
const eraseWhileDown = async (userId: string) => {
  await athletes.fake('/_fake/events/fail', { status: 503, times: 1 })
  return athletes.as(userId, '/v1/me', { method: 'DELETE' })
}

const keptFor = (days: number) =>
  asOwner(
    ownerUrl,
    'update providers.revocations set kept_on = current_date - $1::int',
    [days]
  )

// The hourly run due once any run that was sending Workouts has ended.
const nextRun = () =>
  runCron(environment, HOURLY, new Date(Date.now() + 3 * 60_000))

describe('erasing an account while Intervals.icu does not answer', () => {
  it('erases everything at once, and ends the connection there once Intervals.icu answers', async () => {
    const { athleteId, token } = await withWorkoutSent('user_down')

    const response = await eraseWhileDown('user_down')

    expect(response.status).toBe(200)
    expect(
      Object.values(await rowsOf(ownerUrl, athleteId, [])).filter(
        (count) => count > 0
      )
    ).toEqual([])
    const rows = await kept()
    expect(rows).toHaveLength(1)
    // Only a random ID, the sealed text, a day and a count, so the database alone says nothing about whose it is.
    expect(Object.keys(rows[0] ?? {}).toSorted()).toEqual([
      'id',
      'kept_on',
      'passes',
      'sealed',
    ])
    for (const secret of [athleteId, 'user_down', FAKE_ATHLETE.id, token])
      expect(JSON.stringify(rows)).not.toContain(secret)

    // A run still sending Workouts may land for two minutes, so nothing is asked before.
    await runCron(environment, HOURLY)
    expect(await eventsOf(athleteId)).toHaveLength(1)
    // Rewritten since, so Postgres itself no longer ties the row to the User remembered as erased.
    expect(
      await asOwner(
        ownerUrl,
        'select e.user_id from athletes.erased_users e join providers.revocations r on r.xmin = e.xmin'
      )
    ).toEqual([])

    await athletes.fake('/_fake/revocations/fail', { status: 503, times: 1 })
    await nextRun()
    expect(await eventsOf(athleteId)).toEqual([])
    expect((await tokens()).revoked).not.toContain(token)
    expect(await kept()).toHaveLength(1)

    await nextRun()
    expect((await tokens()).revoked).toContain(token)
    expect(await kept()).toEqual([])
  })

  it('leaves the new connection alone when the same Intervals.icu account signed up again', async () => {
    const { athleteId, token } = await withWorkoutSent('user_leaves')
    expect((await eraseWhileDown('user_leaves')).status).toBe(200)
    const again = await withWorkoutSent('user_returns')

    await nextRun()

    const { revoked } = await tokens()
    expect(revoked).not.toContain(token)
    expect(revoked).not.toContain(again.token)
    expect(await kept()).toEqual([])
    expect(await eventsOf(athleteId)).toEqual([])
    expect(await eventsOf(again.athleteId)).toHaveLength(1)
    await athletes.as('user_returns', '/v1/me', { method: 'DELETE' })
  })

  it('never revokes while someone is connecting, nor connects while it revokes', async () => {
    const { token } = await withWorkoutSent('user_races')
    expect((await eraseWhileDown('user_races')).status).toBe(200)
    const other = new Client({ connectionString: ownerUrl })
    await other.connect()
    const lock = "hashtextextended('connecting intervals.icu', 0)"
    try {
      await other.query(`begin; select pg_advisory_xact_lock_shared(${lock})`)
      await nextRun()
      const whileConnecting = await tokens()
      await other.query(`commit; begin; select pg_advisory_xact_lock(${lock})`)
      const connecting = athletes.connectAs('user_connects')
      await new Promise((resolve) => setTimeout(resolve, 500))
      const whileRevoking = await tokens()
      await other.query('commit')
      await connecting

      expect(whileConnecting.revoked).not.toContain(token)
      expect(whileRevoking.issued).toEqual(whileConnecting.issued)
      expect((await tokens()).issued).toHaveLength(
        whileRevoking.issued.length + 1
      )
    } finally {
      await other.end()
    }
    await athletes.as('user_connects', '/v1/me', { method: 'DELETE' })
  })

  it('keeps a token that does not open, and forgets it after 30 days, reporting both naming no one', async () => {
    const { athleteId, token } = await withWorkoutSent('user_never')
    expect((await eraseWhileDown('user_never')).status).toBe(200)
    await keptFor(29)
    await asOwner(
      ownerUrl,
      `update providers.revocations set sealed = 'v1.a.b'`
    )
    await nextRun()
    const unopenable = await sentry.nextEvent()
    expect(await kept()).not.toEqual([])

    await keptFor(30)
    await nextRun()

    expect(await kept()).toEqual([])
    expect((await tokens()).revoked).not.toContain(token)
    const givenUp = await sentry.nextEvent()
    expect(
      [unopenable, givenUp].map(
        ({ event }) => event.exception?.values?.at(-1)?.type
      )
    ).toEqual(['RevocationUnopenable', 'RevocationGivenUp'])
    expect(unopenable.raw + givenUp.raw).not.toContain(athleteId)
  })
})
