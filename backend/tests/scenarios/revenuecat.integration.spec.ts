import { createHmac, randomUUID } from 'node:crypto'

import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete, UpdatePage } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  FAKE_REVENUECAT_WEBHOOK_SECRET,
  type SubscriberState,
} from '@/tests/fake-revenuecat/app'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'

const NIGHTLY = '30 3 * * *'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'revenuecat'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const webhookUrl = () => `${environment.services.api?.url}/webhooks/revenuecat`

const answerTo = async (user: string, path: string): Promise<unknown> => {
  const response = await fetch(`${environment.services.api?.url}${path}`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(user)}` },
  })
  return response.json()
}

const me = async (user: string) => Athlete.parse(await answerTo(user, '/v1/me'))

/** Has the API read their Entitlement now, as the app does after a purchase. */
const refresh = async (user: string) =>
  fetch(`${environment.services.api?.url}/v1/entitlement/refresh`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await clerk.sessionToken(user)}` },
  })

const fake = async (path: string, body: unknown): Promise<unknown> =>
  (
    await fetch(
      `${environment.services.revenuecat?.url}/_fake/revenuecat${path}`,
      { method: 'POST', body: JSON.stringify(body) }
    )
  ).json()

const subscribe = (
  id: string,
  state: SubscriberState,
  product = 'trainwise.monthly'
) => fake(`/subscribers/${id}`, { state, product })

/** Sends the webhooks of the state last set, and answers how the API answered each. */
const announce = async (id: string, secret?: string): Promise<number[]> => {
  const { sent } = (await fake('/webhooks/send', {
    to: webhookUrl(),
    id,
    secret,
  })) as { sent: { status: number }[] }
  return sent.map(({ status }) => status)
}

/** Waits until this many reads of the Athlete's Entitlement were asked for, and every one handled. */
const readTimes = (athleteId: string, count: number) =>
  waitForRows(
    ownerUrl,
    `select h.message_id from outbox.messages m
     left join outbox.handled_messages h on h.message_id = m.id
     where m.type = 'read entitlement' and m.athlete_id = '${athleteId}'`,
    (rows) => rows.length === count && rows.every((row) => row.message_id)
  )

const stored = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select active, product_id, had_trial from athletes.entitlements where athlete_id = $1',
    [athleteId]
  )

describe('a RevenueCat webhook', () => {
  it('changes nothing with the wrong secret, and with the right one gives access, on the Athlete and in their Update', async () => {
    const { id, entitlement: before } = await me('user_buys')
    await subscribe(id, 'active')

    expect(await announce(id, 'not-the-secret')).toEqual([401])
    expect(await stored(id)).toEqual([])
    expect(before).toMatchObject({ active: false, hadTrial: false })

    expect(await announce(id)).toEqual([200])
    // RevenueCat may deliver one twice, which asks nothing more.
    expect(await announce(id)).toEqual([200])
    await readTimes(id, 1)

    const { entitlement } = await me('user_buys')
    expect(entitlement).toMatchObject({
      active: true,
      kind: 'paid',
      store: 'app store',
      billing: 'monthly',
      renews: true,
      hadTrial: false,
    })
    expect(
      UpdatePage.parse(await answerTo('user_buys', '/v1/updates')).entitlement
    ).toEqual(entitlement)
    expect(await stored(id)).toMatchObject([{ product_id: 'prodmonthly' }])
  })

  it("stores what RevenueCat's API says, not what the webhook says", async () => {
    const { id } = await me('user_payload')
    await subscribe(id, 'expired')
    const body = JSON.stringify({
      event: {
        id: randomUUID(),
        type: 'INITIAL_PURCHASE',
        app_user_id: id,
        expiration_at_ms: Date.now() + 365 * 86_400_000,
      },
    })
    const sentAt = Math.floor(Date.now() / 1000)
    const hmac = createHmac('sha256', FAKE_REVENUECAT_WEBHOOK_SECRET)
      .update(`${sentAt}.${body}`)
      .digest('hex')

    const response = await fetch(webhookUrl(), {
      method: 'POST',
      headers: { 'X-RevenueCat-Webhook-Signature': `t=${sentAt},v1=${hmac}` },
      body,
    })
    await readTimes(id, 1)

    expect(response.status).toBe(200)
    expect(await stored(id)).toMatchObject([{ active: false }])
    expect((await me('user_payload')).entitlement).toMatchObject({
      active: false,
      kind: null,
    })
  })

  it('is paid until the end of the next period once the store has charged for it early, a trial included', async () => {
    const { id } = await me('user_renewed_early')
    await subscribe(id, 'trial')
    await subscribe(id, 'renewed early')
    await announce(id)
    await readTimes(id, 1)

    const { entitlement } = await me('user_renewed_early')
    expect(entitlement).toMatchObject({ kind: 'paid', hadTrial: true })
    expect(Date.parse(entitlement?.endsAt ?? '')).toBeGreaterThan(
      Date.now() + 30 * 86_400_000
    )
  })

  it('still counts a trial that ended, also one only the webhook told of', async () => {
    const [ended, paidOn] = await Promise.all([
      me('user_trial_ended'),
      me('user_trial_paid_on'),
    ])
    await subscribe(ended.id, 'trial', 'trainwise.yearly')
    await announce(ended.id)
    await readTimes(ended.id, 1)
    expect((await me('user_trial_ended')).entitlement?.billing).toBe('yearly')
    await subscribe(ended.id, 'expired')
    await announce(ended.id)
    await subscribe(paidOn.id, 'trial')
    await subscribe(paidOn.id, 'active')
    await announce(paidOn.id)
    await Promise.all([readTimes(ended.id, 2), readTimes(paidOn.id, 1)])

    expect((await me('user_trial_ended')).entitlement).toMatchObject({
      active: false,
      hadTrial: true,
    })
    expect((await me('user_trial_paid_on')).entitlement).toMatchObject({
      active: true,
      kind: 'paid',
      hadTrial: true,
    })
  })
})

describe('a refresh the app asks for', () => {
  it('gives access before any webhook, and leaves it when RevenueCat has no customer', async () => {
    const [bought, unknown] = await Promise.all([
      me('user_bought'),
      me('user_kept'),
    ])
    await subscribe(bought.id, 'trial')
    await asOwner(
      ownerUrl,
      `insert into athletes.entitlements (athlete_id, active, ends_at, kind)
       values ($1, true, now() + interval '1 day', 'paid')`,
      [unknown.id]
    )

    const answer = Athlete.parse(await (await refresh('user_bought')).json())
    expect(answer).toEqual(await me('user_bought'))
    expect(answer.entitlement).toMatchObject({ active: true, kind: 'trial' })
    expect(
      Athlete.parse(await (await refresh('user_kept')).json()).entitlement
    ).toMatchObject({ active: true, kind: 'paid' })
  })

  it('answers 503 while RevenueCat is unavailable, and asks it nothing for a Synthetic Athlete', async () => {
    const { id } = await me('user_synthetic')
    await asOwner(
      ownerUrl,
      'update athletes.athletes set synthetic = true where id = $1',
      [id]
    )
    // Fails the next request alone, so the Synthetic Athlete's would use it up.
    await fake('/fail', { status: 503, retryAfter: '7' })

    expect((await refresh('user_synthetic')).status).toBe(200)
    const waiting = await refresh('user_waiting')
    expect(waiting.status).toBe(503)
    expect(waiting.headers.get('Retry-After')).toBe('7')
  })
})

describe('the nightly run', () => {
  it('reads again an Entitlement whose end has passed and a purchase the app asked about too early, and keeps one RevenueCat has no customer for', async () => {
    const [renewed, early, unknown, current] = await Promise.all([
      me('user_renewed'),
      me('user_early'),
      me('user_unknown'),
      me('user_current'),
    ])
    await subscribe(renewed.id, 'active')
    expect((await refresh('user_early')).status).toBe(200)
    await subscribe(early.id, 'active')
    await asOwner(
      ownerUrl,
      `insert into athletes.entitlements (athlete_id, active, ends_at, kind, product_id, store)
       select id, true, now() + ends_in, 'paid', 'prodyearly', 'app store'
       from (values ($1::uuid, interval '-2 hours'), ($2, interval '-30 minutes'), ($3, interval '1 day')) as given(id, ends_in)`,
      [renewed.id, unknown.id, current.id]
    )
    expect((await me('user_renewed')).entitlement).toMatchObject({
      active: false,
      kind: null,
    })

    await runCron(environment, NIGHTLY)
    await Promise.all(
      [renewed, early, unknown].map(({ id }) => readTimes(id, 1))
    )

    expect((await me('user_renewed')).entitlement?.active).toBe(true)
    expect((await me('user_early')).entitlement?.active).toBe(true)
    expect(await stored(unknown.id)).toMatchObject([
      { active: true, product_id: 'prodyearly' },
    ])
    await readTimes(current.id, 0)
  })
})
