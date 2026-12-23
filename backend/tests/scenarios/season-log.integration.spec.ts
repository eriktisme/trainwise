import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { migratedDatabase } from '@/tests/database'
import { FAKE_BREVO_LIST } from '@/tests/fake-intervals/brevo'
import { LOCAL_BREVO_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { TURNSTILE_DUMMY_TOKEN } from '@/tests/fake-intervals/turnstile'
import { asOwner } from '@/tests/jobs'
import { localSentry } from '@/tests/sentry'
import { serviceBinding } from '@/tests/service-binding'

const sentry = await localSentry()

let environment: TestEnvironment
let ownerUrl: string
let binding: Awaited<ReturnType<typeof serviceBinding<'Waitlist'>>>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'intervals'],
    settings: { sentryDsn: sentry.dsn },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  binding = await serviceBinding('Waitlist')
})

afterAll(async () => {
  await binding.dispose()
  await sentry.close()
})

const fakeUrl = (): string => {
  const url = environment.services.intervals?.url
  if (url === undefined) throw new Error('The fakes are not running.')
  return url
}

const LIST = Number(FAKE_BREVO_LIST)

// As the site's Worker asks it.
const join = (email: string) =>
  binding.backend.join(email, TURNSTILE_DUMMY_TOKEN, '203.0.113.7', true)

const subscribers = () =>
  asOwner(
    ownerUrl,
    'select email, confirmed_at from season_log.subscribers order by email'
  )

const confirmationsSent = async () =>
  (
    (await (await fetch(`${fakeUrl()}/_fake/brevo/confirmations`)).json()) as {
      confirmations: { email: string }[]
    }
  ).confirmations.map(({ email }) => email)

// What Brevo sends once something happens on the list.
const brevoWebhook = (body: unknown, token = LOCAL_BREVO_WEBHOOK_SECRET) =>
  fetch(`${environment.services.api?.url}/webhooks/brevo`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

const confirmed = (email: string) =>
  brevoWebhook({ event: 'list_addition', email, list_id: [LIST] })

describe('the season log list', () => {
  it('keeps an address only once its owner confirms, keeps when they first did, and lets it go when Brevo says it unsubscribed', async () => {
    expect(await join('Runner@Example.com')).toBe('joined')
    expect(await confirmationsSent()).toContain('runner@example.com')
    expect(await subscribers()).toEqual([])

    expect((await confirmed('runner@example.com')).status).toBe(200)
    const [first] = await subscribers()
    expect(first?.email).toBe('runner@example.com')
    await confirmed('runner@example.com')
    expect(await subscribers()).toEqual([first])

    const response = await brevoWebhook({
      event: 'unsubscribe',
      email: 'runner@example.com',
      list_id: [LIST],
    })

    expect(response.status).toBe(200)
    expect(await subscribers()).toEqual([])
  })

  it("refuses a webhook without Brevo's token, keeping and removing no one", async () => {
    await confirmed('kept@example.com')

    const refused = await Promise.all([
      brevoWebhook(
        {
          event: 'list_addition',
          email: 'forged@example.com',
          list_id: [LIST],
        },
        'a-guess'
      ),
      brevoWebhook({ event: 'unsubscribe', email: 'kept@example.com' }, ''),
    ])

    expect(refused.map(({ status }) => status)).toEqual([401, 401])
    expect((await subscribers()).map(({ email }) => email)).toEqual([
      'kept@example.com',
    ])
  })

  it('reports to Sentry that Brevo refused, without the address, when joining fails', async () => {
    await fetch(`${fakeUrl()}/_fake/brevo/fail`, {
      method: 'POST',
      body: JSON.stringify({ status: 400, times: 1 }),
    })

    expect(await join('refused@example.com')).toBe('failed')

    const { event, raw } = await sentry.nextEvent()
    expect(event.exception?.values?.at(-1)?.value).toBe(
      'BrevoRefused 400.failing'
    )
    expect(event.transaction).toBe('waitlist join')
    expect(raw).not.toContain('refused@example.com')
  })
})
