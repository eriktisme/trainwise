import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk, signedClerkWebhook } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_CLERK_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, leaseFreed } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ;({ ownerUrl } = await migratedDatabase(environment))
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

const connectionOf = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select provider from providers.connections where athlete_id = $1',
    [athleteId]
  )

// Connecting starts a run sending Workouts, and erasing while it holds the lease is put off for the lease's length.
const connected = async (userId: string) => {
  const connection = await athletes.connectAs(userId)
  await athletes.importEnded(connection)
  await leaseFreed(ownerUrl, connection.athleteId)
  return connection
}

describe('a User deleted at Clerk', () => {
  it('is erased and remembered, is not deleted at Clerk again, and the same delivery again changes nothing', async () => {
    const connection = await connected('user_deleted_at_clerk')
    const signed = await userDeleted('user_deleted_at_clerk')

    const first = await deliver(signed)
    const again = await deliver(signed)

    expect(first.status).toBe(200)
    expect(again.status).toBe(200)
    expect(await athleteOf('user_deleted_at_clerk')).toEqual([])
    expect(await connectionOf(connection.athleteId)).toEqual([])
    expect(
      await asOwner(
        ownerUrl,
        'select user_id from athletes.erased_users where user_id = $1',
        ['user_deleted_at_clerk']
      )
    ).toHaveLength(1)
    expect(await athletes.fake('/_fake/clerk/deleted')).toEqual({
      deleted: [],
    })
  })

  it('is kept while Intervals.icu cannot revoke the token, so Svix sends it again', async () => {
    const connection = await connected('user_deleted_while_down')
    await athletes.fake('/_fake/revocations/fail', { status: 503, times: 1 })

    const first = await deliver(await userDeleted('user_deleted_while_down'))
    const kept = await connectionOf(connection.athleteId)
    const retried = await deliver(await userDeleted('user_deleted_while_down'))

    expect(first.status).toBe(503)
    expect(kept).toEqual([{ provider: 'intervals.icu' }])
    expect(retried.status).toBe(200)
    expect(await athleteOf('user_deleted_while_down')).toEqual([])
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
