import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete, OfferingAnswer, UpdatePage } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { testClockHeaders, withDaysAhead } from '@/domain/platform/test-clock'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { FAKE_CLERK_SECRET } from '@/tests/fake-intervals/clerk'
import { asOwner } from '@/tests/jobs'

const DAY_MS = 86_400_000
const LAUNCH_AT = new Date(Date.now() + 3 * DAY_MS).toISOString()

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'intervals'],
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

describe('a beta tester', () => {
  it('has access from their first Update until launch, and not after', async () => {
    const { entitlement } = UpdatePage.parse(
      await (await as('user_tester', '/v1/updates')).json()
    )

    expect(entitlement).toMatchObject({
      active: true,
      kind: 'granted',
      endsAt: LAUNCH_AT,
    })
    expect((await me('user_tester')).entitlement).toEqual(entitlement)
    expect(
      (await withDaysAhead(4, () => me('user_tester'))).entitlement
    ).toMatchObject({ active: false, kind: null })
  })
})
