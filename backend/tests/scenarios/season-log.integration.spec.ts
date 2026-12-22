import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { joinWaitlist } from '@/domain/platform/waitlist'
import { migratedDatabase } from '@/tests/database'
import {
  FAKE_BREVO_DOI_TEMPLATE,
  FAKE_BREVO_KEY,
  FAKE_BREVO_LIST,
} from '@/tests/fake-intervals/brevo'
import { FAKE_CLERK_SECRET } from '@/tests/fake-intervals/clerk'
import { LOCAL_BREVO_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import {
  TURNSTILE_DUMMY_TOKEN,
  TURNSTILE_PASSING_SECRET,
} from '@/tests/fake-intervals/turnstile'
import { asOwner } from '@/tests/jobs'

let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'console'],
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const fakeUrl = (): string => {
  const url = environment.services.intervals?.url
  if (url === undefined) throw new Error('The fakes are not running.')
  return url
}

const LIST = Number(FAKE_BREVO_LIST)

// What the API's Waitlist entrypoint does, with the fakes it reaches locally.
const join = (email: string) =>
  joinWaitlist(
    {
      email,
      token: TURNSTILE_DUMMY_TOKEN,
      ip: '203.0.113.7',
      seasonLog: true,
    },
    {
      clerk: { apiUrl: fakeUrl(), secretKey: FAKE_CLERK_SECRET },
      turnstile: { url: fakeUrl(), secretKey: TURNSTILE_PASSING_SECRET },
      brevo: {
        url: fakeUrl(),
        apiKey: FAKE_BREVO_KEY,
        listId: FAKE_BREVO_LIST,
        doiTemplateId: FAKE_BREVO_DOI_TEMPLATE,
        confirmedUrl: 'https://trainwise.dev/season-log/confirmed',
      },
    }
  )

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
})
