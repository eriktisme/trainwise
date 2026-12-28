import { afterEach, describe, expect, it, vi } from 'vitest'

import { LOCAL_CLERK_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { signedClerkWebhook } from '@/tests/clerk'

import {
  ClerkEmailShared,
  clerkWebhookOf,
  deleteClerkUser,
  findClerkUserByEmail,
  isOnWaitlist,
} from './clerk'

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

describe('finding a User at Clerk by email', () => {
  const user = (id: string, address: string, status = 'verified') => ({
    id,
    email_addresses: [
      { email_address: 'other@example.com', verification: { status } },
      { email_address: address, verification: { status } },
    ],
  })

  const find = (body: unknown, email = 'runner@example.com') =>
    findClerkUserByEmail(SETTINGS, email, async () => Response.json(body))

  it('finds the User who verified it, as a second address and in any case', async () => {
    expect(
      await find([user('user_a', 'Runner@example.com')], 'runner@Example.com')
    ).toEqual({ outcome: 'found', userId: 'user_a' })
  })

  it('finds no one for an address nobody verified, nor a User Clerk answers with who has another', async () => {
    for (const other of [
      user('user_a', 'runner@example.com', 'unverified'),
      user('user_a', 'runner2@example.com'),
    ])
      expect(await find([other])).toEqual({ outcome: 'no user' })
  })

  it('keeps the email out of the error when two Users have it', async () => {
    const found = find([
      user('user_a', 'runner@example.com'),
      user('user_b', 'RUNNER@example.com'),
    ])
    await expect(found).rejects.toThrow(ClerkEmailShared)
    await expect(found).rejects.not.toThrow('runner')
  })

  it('tells Clerk failing or refusing TrainWise apart from no User', async () => {
    const at = (fetcher: typeof fetch) =>
      findClerkUserByEmail(SETTINGS, 'runner@example.com', fetcher)
    for (const down of [
      answering(503),
      answering(429),
      answering(200),
      async () => Promise.reject(new TypeError('no route')),
    ])
      expect(await at(down)).toEqual({ outcome: 'unavailable' })
    expect(await at(answering(401))).toEqual({
      outcome: 'refused',
      status: 401,
    })
  })
})

describe('looking for a User on the waitlist', () => {
  const JOINED = Date.parse('2026-12-01T12:00:00Z')

  const look = (
    entries: readonly { email_address: string; created_at: number }[],
    {
      status = 'verified',
      closedAt = null,
    }: { status?: string; closedAt?: Date | null } = {}
  ) =>
    isOnWaitlist(SETTINGS, 'user_a', closedAt, async (input) => {
      const { pathname } = new URL(input as URL)
      if (pathname === '/v1/waitlist_entries')
        return Response.json({ data: entries, total_count: entries.length })
      return Response.json({
        id: 'user_a',
        email_addresses: [
          { email_address: 'Runner@example.com', verification: { status } },
        ],
      })
    })
  const entry = (address: string) => ({
    email_address: address,
    created_at: JOINED,
  })

  it('finds an address in any case, and none that only contains it', async () => {
    expect(await look([entry('runner@Example.com')])).toEqual({
      outcome: 'on waitlist',
    })
    expect(await look([entry('trailrunner@example.com')])).toEqual({
      outcome: 'not on waitlist',
    })
  })

  it('does not count an address the User never verified', async () => {
    expect(
      await look([entry('runner@example.com')], { status: 'unverified' })
    ).toEqual({ outcome: 'not on waitlist' })
  })

  it('counts joining before the waitlist closed, and not from then on', async () => {
    const at = (closedAt: number) =>
      look([entry('runner@example.com')], { closedAt: new Date(closedAt) })

    expect(await at(JOINED + 1)).toEqual({ outcome: 'on waitlist' })
    expect(await at(JOINED)).toEqual({ outcome: 'not on waitlist' })
  })

  it('tells Clerk failing or refusing TrainWise apart from a User it does not have', async () => {
    const at = (status: number) =>
      isOnWaitlist(SETTINGS, 'user_a', null, answering(status))

    expect(await at(404)).toEqual({ outcome: 'not on waitlist' })
    expect(await at(503)).toMatchObject({ outcome: 'unavailable' })
    expect(await at(401)).toEqual({ outcome: 'refused', status: 401 })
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

    for (const secret of ['', 'whsec_', 'whsec_not base64!'])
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
