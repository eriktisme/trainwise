import { afterEach, describe, expect, it, vi } from 'vitest'

import { LOCAL_CLERK_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { signedClerkWebhook } from '@/tests/clerk'

import { clerkWebhookOf, deleteClerkUser } from './clerk'

const SETTINGS = { apiUrl: 'https://clerk.test', secretKey: 'sk_test' }

const answering =
  (status: number, headers: Record<string, string> = {}): typeof fetch =>
  async () =>
    new Response(null, { status, headers })

describe('deleting a User at Clerk', () => {
  it('counts a User Clerk no longer has as deleted, so a retry finishes', async () => {
    expect(
      await deleteClerkUser(SETTINGS, 'user_gone', answering(404))
    ).toEqual({ outcome: 'deleted' })
  })

  it('asks for a retry when Clerk is busy or failing, after the time it names', async () => {
    expect(
      await deleteClerkUser(
        SETTINGS,
        'user_busy',
        answering(429, { 'Retry-After': '30' })
      )
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: 30 })
    expect(
      await deleteClerkUser(SETTINGS, 'user_busy', answering(503))
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: undefined })
  })

  it('names a refusal of TrainWise itself, which no retry fixes, apart from a failure', async () => {
    for (const status of [401, 403, 422])
      expect(
        await deleteClerkUser(SETTINGS, 'user_refused', answering(status))
      ).toEqual({ outcome: 'refused', status })
  })
})

describe('reading a Clerk webhook', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const USER_DELETED = {
    type: 'user.deleted',
    data: { object: 'user', id: 'user_gone', deleted: true },
  }

  const read = async (
    signed: { headers: Record<string, string>; body: string },
    secret = LOCAL_CLERK_WEBHOOK_SECRET
  ) =>
    clerkWebhookOf(
      new Request('https://api.test/webhooks/clerk', {
        method: 'POST',
        ...signed,
      }),
      secret
    )

  it('names the User a signed user.deleted is about', async () => {
    expect(
      await read(
        await signedClerkWebhook(LOCAL_CLERK_WEBHOOK_SECRET, USER_DELETED)
      )
    ).toEqual({ outcome: 'user deleted', userId: 'user_gone' })
  })

  it('refuses one signed with another secret, changed after signing, unsigned, or outside the replay window', async () => {
    const other = await signedClerkWebhook(
      `whsec_${btoa('another-secret')}`,
      USER_DELETED
    )
    const signed = await signedClerkWebhook(
      LOCAL_CLERK_WEBHOOK_SECRET,
      USER_DELETED
    )
    const changed = {
      ...signed,
      body: signed.body.replace('user_gone', 'user_other'),
    }
    const unsigned = {
      ...signed,
      headers: { 'Content-Type': 'application/json' },
    }
    const stale = await signedClerkWebhook(
      LOCAL_CLERK_WEBHOOK_SECRET,
      USER_DELETED,
      new Date(Date.now() - 6 * 60_000)
    )

    for (const request of [other, changed, unsigned, stale])
      expect(await read(request)).toEqual({ outcome: 'refused' })
  })

  it('tells a missing or malformed secret apart from a bad signature', async () => {
    // Clerk's own fallback reads this, so a missing secret must not quietly use it.
    vi.stubEnv('CLERK_WEBHOOK_SIGNING_SECRET', LOCAL_CLERK_WEBHOOK_SECRET)
    const signed = await signedClerkWebhook(
      LOCAL_CLERK_WEBHOOK_SECRET,
      USER_DELETED
    )

    for (const secret of ['', 'whsec_', 'sk_live_not-a-signing-secret'])
      expect(await read(signed, secret)).toEqual({ outcome: 'misconfigured' })
  })

  it('ignores any other event', async () => {
    expect(
      await read(
        await signedClerkWebhook(LOCAL_CLERK_WEBHOOK_SECRET, {
          type: 'user.updated',
          data: { object: 'user', id: 'user_gone' },
        })
      )
    ).toEqual({ outcome: 'ignored' })
  })
})
