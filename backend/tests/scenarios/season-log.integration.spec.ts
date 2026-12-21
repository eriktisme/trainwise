import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { connect, type Connection } from '@/domain/db/connection'
import { subscribe } from '@/domain/platform/season-log'
import { joinWaitlist } from '@/domain/platform/waitlist'
import { migratedDatabase } from '@/tests/database'
import { FAKE_BREVO_KEY, FAKE_BREVO_LIST } from '@/tests/fake-intervals/brevo'
import { FAKE_CLERK_SECRET } from '@/tests/fake-intervals/clerk'
import { LOCAL_BREVO_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import {
  TURNSTILE_DUMMY_TOKEN,
  TURNSTILE_PASSING_SECRET,
} from '@/tests/fake-intervals/turnstile'
import { asOwner } from '@/tests/jobs'

let environment: TestEnvironment
let ownerUrl: string
let connection: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', { without: ['jobs'] })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
})

afterAll(async () => {
  await connection.close()
})

const fakeUrl = (): string => {
  const url = environment.services.intervals?.url
  if (url === undefined) throw new Error('The fakes are not running.')
  return url
}

// What the API's Waitlist entrypoint does, with the API's own login and the fakes it reaches locally.
const join = (email: string, seasonLog: boolean) =>
  joinWaitlist(
    { email, token: TURNSTILE_DUMMY_TOKEN, ip: '203.0.113.7', seasonLog },
    {
      clerk: { apiUrl: fakeUrl(), secretKey: FAKE_CLERK_SECRET },
      turnstile: { url: fakeUrl(), secretKey: TURNSTILE_PASSING_SECRET },
      brevo: {
        url: fakeUrl(),
        apiKey: FAKE_BREVO_KEY,
        listId: FAKE_BREVO_LIST,
      },
    },
    {
      subscribe: (address) =>
        connection.asSeasonLog((tx) => subscribe(tx, address)),
    }
  )

const subscribers = () =>
  asOwner(
    ownerUrl,
    'select email, subscribed_at from season_log.subscribers order by email'
  )

const brevoContacts = async () =>
  (
    (await (await fetch(`${fakeUrl()}/_fake/brevo/contacts`)).json()) as {
      contacts: { email: string; listIds: number[] }[]
    }
  ).contacts.map(({ email, listIds }) => ({ email, listIds }))

const brevoWebhook = (body: unknown, token = LOCAL_BREVO_WEBHOOK_SECRET) =>
  fetch(`${environment.services.api?.url}/webhooks/brevo`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

describe('the season log list', () => {
  it('keeps an address that asked, once, with when it first asked, and lets it go when Brevo says it unsubscribed', async () => {
    expect(await join('Runner@Example.com', true)).toBe('joined')
    const [first] = await subscribers()
    expect(await join('runner@example.com', true)).toBe('joined')
    expect(await join('quiet@example.com', false)).toBe('joined')

    expect(await subscribers()).toEqual([first])
    expect(first?.email).toBe('runner@example.com')
    expect(await brevoContacts()).toEqual([
      { email: 'runner@example.com', listIds: [Number(FAKE_BREVO_LIST)] },
    ])

    const response = await brevoWebhook({
      event: 'unsubscribe',
      email: 'runner@example.com',
      list_id: [Number(FAKE_BREVO_LIST)],
    })

    expect(response.status).toBe(200)
    expect(await subscribers()).toEqual([])
  })

  it("refuses a webhook without Brevo's token, removing no one", async () => {
    expect(await join('kept@example.com', true)).toBe('joined')

    const response = await brevoWebhook(
      { event: 'unsubscribe', email: 'kept@example.com' },
      'a-guess'
    )

    expect(response.status).toBe(401)
    expect((await subscribers()).map(({ email }) => email)).toEqual([
      'kept@example.com',
    ])
  })
})
