import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { ErasedAccount, ErasureRefusal } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, leaseFreed } from '@/tests/jobs'
import { localSentry } from '@/tests/sentry'

const clerk = await localClerk()
const sentry = await localSentry()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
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
  ;({ ownerUrl, workerUrl } = await migratedDatabase(environment))
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
})

const erase = (userId: string) =>
  athletes.as(userId, '/v1/me', { method: 'DELETE' })

const athleteOf = (userId: string) =>
  asOwner(ownerUrl, 'select id from athletes.athletes where user_id = $1', [
    userId,
  ])

const connectionOf = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select provider from providers.connections where athlete_id = $1',
    [athleteId]
  )

const clerkDeleted = async () =>
  ((await athletes.fake('/_fake/clerk/deleted')) as { deleted: string[] })
    .deleted

afterAll(async () => {
  await sentry.close()
})

describe('erasing an account that fails part-way', () => {
  it('deletes nothing while Intervals.icu cannot revoke the token, and the same request again finishes', async () => {
    const connection = await athletes.connectAs('user_intervals_down')
    await athletes.importEnded(connection)
    // Connecting starts a run sending Workouts, and erasing while it holds the lease is put off for the lease's length.
    await leaseFreed(ownerUrl, connection.athleteId)
    await athletes.fake('/_fake/revocations/fail', { status: 503, times: 1 })

    const first = await erase('user_intervals_down')
    const kept = await connectionOf(connection.athleteId)
    const second = await erase('user_intervals_down')

    expect(first.status).toBe(503)
    expect(first.headers.get('Retry-After')).toBe('60')
    expect(ErasureRefusal.parse(await first.json())).toEqual({
      error: 'unavailable',
    })
    expect(kept).toEqual([{ provider: 'intervals.icu' }])
    expect(second.status).toBe(200)
    expect(ErasedAccount.parse(await second.json())).toEqual({
      status: 'erased',
    })
    expect(await connectionOf(connection.athleteId)).toEqual([])
    expect(await athleteOf('user_intervals_down')).toEqual([])
    expect(await clerkDeleted()).toContain('user_intervals_down')
  })

  it("deletes nothing while Anthropic cannot delete the Coach's batches, and the same request again finishes", async () => {
    const connection = await athletes.connectAs('user_anthropic_down')
    await athletes.importEnded(connection)
    await leaseFreed(ownerUrl, connection.athleteId)
    await asOwner(
      ownerUrl,
      `insert into coaching.batches (id, athlete_id, turn_id, call, attempt) values ('msgbatch_down', $1, gen_random_uuid(), 1, 1)`,
      [connection.athleteId]
    )
    // Erasure's calls to Anthropic are never retried, so one failure is the whole request's; then a refusal, as a rotated gateway token's.
    await athletes.fake('/_fake/claude/batches/fail', { status: 529, times: 1 })
    await athletes.fake('/_fake/claude/batches/fail', { status: 401, times: 1 })

    const first = await erase('user_anthropic_down')
    const refused = await erase('user_anthropic_down')
    const reported = await sentry.nextEvent()
    const kept = await athleteOf('user_anthropic_down')
    const third = await erase('user_anthropic_down')

    expect(first.status).toBe(503)
    expect(first.headers.get('Retry-After')).toBe('60')
    expect(refused.status).toBe(503)
    expect(reported.event.exception?.values?.at(-1)?.value).toBe(
      'ClaudeRefused 401'
    )
    expect(kept).toHaveLength(1)
    expect(third.status).toBe(200)
    expect(await athleteOf('user_anthropic_down')).toEqual([])
  })

  it('finishes at Clerk on a retry once the rows are already gone, and no request meanwhile makes the Athlete again', async () => {
    await athletes.as('user_clerk_down', '/v1/me')
    await athletes.fake('/_fake/clerk/fail', { status: 503, times: 1 })

    const first = await erase('user_clerk_down')
    const meanwhile = await athletes.as('user_clerk_down', '/v1/me')
    const between = await athleteOf('user_clerk_down')
    const second = await erase('user_clerk_down')

    expect(first.status).toBe(503)
    expect(meanwhile.status).toBe(401)
    expect(between).toEqual([])
    expect(second.status).toBe(200)
    expect(await athleteOf('user_clerk_down')).toEqual([])
    expect(await clerkDeleted()).toContain('user_clerk_down')
  })

  it('reports a Clerk refusal, which no retry fixes, naming no one, and still asks the Athlete to try again', async () => {
    await athletes.as('user_clerk_refuses', '/v1/me')
    await athletes.fake('/_fake/clerk/fail', { status: 422, times: 1 })

    const first = await erase('user_clerk_refuses')
    const reported = await sentry.nextEvent()
    const second = await erase('user_clerk_refuses')

    expect(first.status).toBe(503)
    expect(reported.event.exception?.values?.at(-1)?.value).toBe(
      'ClerkRefused 422'
    )
    expect(reported.raw).not.toContain('user_clerk_refuses')
    expect(second.status).toBe(200)
    expect(await clerkDeleted()).toContain('user_clerk_refuses')
  })
})

describe('a Synthetic Athlete', () => {
  it('is refused, and keeps both its Athlete and its User', async () => {
    const worker = await connect(workerUrl)
    try {
      await worker.asUser('user_synthetic_erase', addSyntheticAthlete)
    } finally {
      await worker.close()
    }

    const response = await erase('user_synthetic_erase')

    expect(response.status).toBe(403)
    expect(ErasureRefusal.parse(await response.json())).toEqual({
      error: 'synthetic athlete',
    })
    expect(await athleteOf('user_synthetic_erase')).toHaveLength(1)
    expect(await clerkDeleted()).not.toContain('user_synthetic_erase')
  })
})
