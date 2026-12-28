import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete, OfferingAnswer } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { testClockHeaders, withDaysAhead } from '@/domain/platform/test-clock'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { FAKE_CLERK_SECRET } from '@/tests/fake-intervals/clerk'
import { asOwner, waitForRows } from '@/tests/jobs'

const DAY_MS = 86_400_000
const LAUNCH_AT = new Date(Date.now() + 3 * DAY_MS).toISOString()

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals', 'revenuecat'],
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      launchAt: LAUNCH_AT,
      betaTesters: 'everyone before launch',
      waitlistOfferCode: 'FIRSTYEAR',
    },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const as = async (user: string, path: string) =>
  fetch(`${environment.services.api?.url}${path}`, {
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(user)}`,
      ...testClockHeaders(),
    },
  })

const me = async (user: string) =>
  Athlete.parse(await (await as(user, '/v1/me')).json())

const atClerk = async (path: string, body: unknown): Promise<void> => {
  const response = await fetch(
    `${environment.services.intervals?.url}${path}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${FAKE_CLERK_SECRET}` },
      body: JSON.stringify(body),
    }
  )
  expect(response.status).toBe(200)
}

const signedUp = (id: string, email: string) =>
  atClerk('/_fake/clerk/users', { id, email, verified: true })

const offering = async (user: string) =>
  OfferingAnswer.parse(await (await as(user, '/v1/offering')).json())

describe('the offering', () => {
  it('is waitlist for an Athlete whose email is on the waitlist, and default for one who is not', async () => {
    await atClerk('/v1/waitlist_entries', {
      email_address: 'early@example.com',
      notify: false,
    })
    await signedUp('user_early', 'early@example.com')
    await signedUp('user_later', 'later@example.com')

    expect(await offering('user_early')).toEqual({
      offering: 'waitlist',
      offerCode: 'FIRSTYEAR',
      missedWaitlistOffer: false,
    })
    expect(await offering('user_later')).toEqual({
      offering: 'default',
      missedWaitlistOffer: false,
    })
  })

  it.each([
    ['had a trial', 'user_had_trial', true, null],
    ['subscribed without one', 'user_subscribed', false, 'app store'],
  ])(
    'is default for an Athlete from the waitlist who %s, and says they missed the offer',
    async (_, user, hadTrial, store) => {
      const email = `${user}@example.com`
      await atClerk('/v1/waitlist_entries', { email_address: email })
      await signedUp(user, email)
      const { id } = await me(user)
      await asOwner(
        ownerUrl,
        'insert into athletes.entitlements (athlete_id, had_trial, store) values ($1, $2, $3)',
        [id, hadTrial, store]
      )

      expect(await offering(user)).toEqual({
        offering: 'default',
        missedWaitlistOffer: true,
      })
    }
  )

  it('is not guessed while Clerk is failing', async () => {
    await atClerk('/_fake/clerk/users/fail', { status: 503 })

    const response = await as('user_early', '/v1/offering')

    expect(response.status).toBe(503)
    expect(response.headers.get('Retry-After')).toBe('60')
  })
})

/** Has the phone ask for an Update, and waits until what that asked for is handled. */
const granted = async (user: string, athleteId: string) => {
  expect((await as(user, '/v1/updates')).status).toBe(200)
  await waitForRows(
    ownerUrl,
    `select h.message_id from outbox.messages m
     join outbox.handled_messages h on h.message_id = m.id
     where m.type = 'grant beta access' and m.athlete_id = '${athleteId}'`,
    (rows) => rows.length === 1
  )
}

const store = (athleteId: string, kind: string) =>
  asOwner(
    ownerUrl,
    `insert into athletes.entitlements (athlete_id, active, ends_at, kind)
     values ($1, true, now() + interval '1 day', $2)`,
    [athleteId, kind]
  )

describe('a beta tester', () => {
  it('has access from their first Update until launch, and not after', async () => {
    const { id, entitlement: before } = await me('user_tester')
    expect(before?.active).toBe(false)

    await granted('user_tester', id)

    expect((await me('user_tester')).entitlement).toMatchObject({
      active: true,
      kind: 'granted',
      endsAt: LAUNCH_AT,
      store: null,
    })
    expect(
      (await withDaysAhead(4, () => me('user_tester'))).entitlement
    ).toMatchObject({ active: false, kind: null })
  })

  it('keeps access until a launch put off since they were granted it', async () => {
    const { id } = await me('user_put_off')
    await store(id, 'granted')

    await granted('user_put_off', id)

    expect((await me('user_put_off')).entitlement?.endsAt).toBe(LAUNCH_AT)
  })

  it('who pays already is granted nothing', async () => {
    const { id } = await me('user_paying')
    await store(id, 'paid')

    expect((await as('user_paying', '/v1/updates')).status).toBe(200)

    // Recorded before the Update answers, so none now means none was asked for.
    expect(
      await asOwner(
        ownerUrl,
        `select id from outbox.messages where type = 'grant beta access' and athlete_id = $1`,
        [id]
      )
    ).toEqual([])
  })
})
