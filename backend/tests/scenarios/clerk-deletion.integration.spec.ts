import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk, signedClerkWebhook } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_CLERK_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, leaseFreed, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ;({ ownerUrl, workerUrl } = await migratedDatabase(environment))
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
})

const userDeleted = (userId: string) =>
  signedClerkWebhook(LOCAL_CLERK_WEBHOOK_SECRET, {
    type: 'user.deleted',
    data: { object: 'user', id: userId, deleted: true },
  })

const deliver = (signed: { headers: Record<string, string>; body: string }) =>
  fetch(`${environment.services.api?.url}/webhooks/clerk`, {
    method: 'POST',
    ...signed,
  })

const athleteOf = (userId: string) =>
  asOwner(ownerUrl, 'select id from athletes.athletes where user_id = $1', [
    userId,
  ])

// The jobs Worker erases from the outbox, so the erasure is done once the User is remembered.
const erased = (userId: string) =>
  waitForRows(
    ownerUrl,
    `select user_id from athletes.erased_users where user_id = '${userId}'`,
    (rows) => rows.length === 1
  )

// Connecting starts a run sending Workouts, and erasing while it holds the lease leaves the token to revoke later.
const connected = async (userId: string) => {
  const connection = await athletes.connectAs(userId)
  await athletes.importEnded(connection)
  await leaseFreed(ownerUrl, connection.athleteId)
  return connection
}

const tokens = async () =>
  (await athletes.fake('/_fake/tokens')) as {
    issued: string[]
    revoked: string[]
  }

const signedIn = (userId: string, session: Record<string, unknown> = {}) =>
  signedClerkWebhook(LOCAL_CLERK_WEBHOOK_SECRET, {
    type: 'session.created',
    data: {
      object: 'session',
      id: 'sess_1',
      user_id: userId,
      actor: null,
      created_at: Date.UTC(2026, 11, 1, 8),
      ...session,
    },
  })

const signIns = async () =>
  (
    await asOwner(
      ownerUrl,
      "select happened_at from athletes.account_history where kind = 'signed in'"
    )
  ).map(({ happened_at: at }) => at)

describe('a sign-in Clerk tells of', () => {
  it('is recorded once, at the time it happened, and only for an Athlete signing in themselves', async () => {
    await athletes.as('user_signs_in', '/v1/me')
    const signed = await signedIn('user_signs_in')

    const answers = [
      await deliver({ ...signed, body: signed.body.replace('sess_1', 'x') }),
      await deliver(signed),
      await deliver(signed),
      // An operator, from Clerk's dashboard.
      await deliver(
        await signedIn('user_signs_in', {
          actor: { sub: 'user_operator' },
          created_at: Date.UTC(2026, 11, 2),
        })
      ),
      await deliver(await signedIn('user_signing_up')),
    ]

    expect(answers.map(({ status }) => status)).toEqual([
      401, 200, 200, 200, 200,
    ])
    expect(await signIns()).toEqual([new Date(Date.UTC(2026, 11, 1, 8))])
    expect(await athleteOf('user_signing_up')).toEqual([])
  })
})

describe('a User deleted at Clerk', () => {
  it('is erased and remembered, with their PostHog person, is not deleted at Clerk again, and the same delivery again changes nothing', async () => {
    await connected('user_deleted_at_clerk')
    const issued = (await tokens()).issued
    const signed = await userDeleted('user_deleted_at_clerk')

    const first = await deliver(signed)
    await erased('user_deleted_at_clerk')
    const again = await deliver(signed)

    expect(first.status).toBe(200)
    expect(again.status).toBe(200)
    expect(await athleteOf('user_deleted_at_clerk')).toEqual([])
    expect((await tokens()).revoked).toEqual(issued)
    expect(await athletes.fake('/_fake/clerk/deleted')).toEqual({
      deleted: [],
    })
    expect(
      (
        (await athletes.fake('/_fake/posthog/deleted')) as {
          deleted: { distinctId: string }[]
        }
      ).deleted.map(({ distinctId }) => distinctId)
    ).toContain('user_deleted_at_clerk')
  })

  it('is erased while Intervals.icu does not answer, keeping only the token to revoke later', async () => {
    await connected('user_deleted_while_down')
    const issued = (await tokens()).issued.at(-1)
    await athletes.fake('/_fake/revocations/fail', { status: 503, times: 1 })

    const response = await deliver(await userDeleted('user_deleted_while_down'))
    await erased('user_deleted_while_down')

    expect(response.status).toBe(200)
    expect((await tokens()).revoked).not.toContain(issued)
    expect(
      await asOwner(ownerUrl, 'select id from providers.revocations')
    ).toHaveLength(1)
    expect(await athleteOf('user_deleted_while_down')).toEqual([])
  })

  it('leaves no history, also when a sign-in arrives after erasing', async () => {
    const { athleteId } = await connected('user_late_sign_in')
    await deliver(await signedIn('user_late_sign_in'))
    const history = () =>
      asOwner(
        ownerUrl,
        'select kind from athletes.account_history where athlete_id = $1',
        [athleteId]
      )
    const before = (await history()).map(({ kind }) => kind)
    await deliver(await userDeleted('user_late_sign_in'))
    await erased('user_late_sign_in')

    const late = await deliver(await signedIn('user_late_sign_in'))

    expect(before).toEqual(
      expect.arrayContaining(['connection made', 'signed in'])
    )
    expect(late.status).toBe(200)
    expect(await history()).toEqual([])
    expect(await athleteOf('user_late_sign_in')).toEqual([])
  })

  it('keeps a Synthetic Athlete, and answers so Svix stops sending', async () => {
    const worker = await connect(workerUrl)
    try {
      await worker.asUser('user_synthetic_at_clerk', addSyntheticAthlete)
    } finally {
      await worker.close()
    }

    const response = await deliver(await userDeleted('user_synthetic_at_clerk'))

    expect(response.status).toBe(200)
    expect(await athleteOf('user_synthetic_at_clerk')).toHaveLength(1)
    // Recorded before the answer, so none now means the jobs Worker is never asked.
    expect(
      await asOwner(
        ownerUrl,
        `select m.id from outbox.messages m join athletes.athletes a on a.id = m.athlete_id
         where a.user_id = $1 and m.type = 'erase account'`,
        ['user_synthetic_at_clerk']
      )
    ).toEqual([])
  })

  it('refuses a webhook whose signature does not match, and erases nothing', async () => {
    await athletes.as('user_forged_deletion', '/v1/me')
    const signed = await userDeleted('user_someone_else')

    const response = await deliver({
      ...signed,
      body: signed.body.replace('user_someone_else', 'user_forged_deletion'),
    })

    expect(response.status).toBe(401)
    expect(await athleteOf('user_forged_deletion')).toHaveLength(1)
  })
})
