import { createHmac } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { text } from 'node:stream/consumers'

import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  FAKE_REVENUECAT_KEY,
  FAKE_REVENUECAT_WEBHOOK_SECRET,
} from '@/tests/fake-revenuecat/app'

let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', { with: ['revenuecat'] })
})

const call = async (path: string, body?: unknown) => {
  const response = await fetch(
    `${environment.services.revenuecat?.url}${path}`,
    {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${FAKE_REVENUECAT_KEY}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    }
  )
  return (await response.json()) as {
    request_date: string
    subscriber: { entitlements: { trainwise: { expires_date: string } } }
    sent: { type: string; status: number }[]
  }
}

/** Stands where the API's webhook route will, and keeps each request as it arrived. */
const receiver = async () => {
  const received: { body: string; signature: string }[] = []
  const server = createServer((request, response) => {
    void text(request).then((body) => {
      received.push({
        body,
        signature: String(request.headers['x-revenuecat-webhook-signature']),
      })
      response.end()
    })
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  return { received, server, url: `http://127.0.0.1:${port}/` }
}

describe('the fake RevenueCat', () => {
  it('reads an expired subscriber back through its REST API', async () => {
    await call('/_fake/revenuecat/subscribers/athlete-1', { state: 'expired' })

    const { request_date, subscriber } = await call('/v1/subscribers/athlete-1')

    expect(
      Date.parse(subscriber.entitlements.trainwise.expires_date)
    ).toBeLessThan(Date.parse(request_date))
  })

  it('sends the webhooks of a grace period, each signed over its body', async () => {
    const { received, server, url } = await receiver()
    try {
      await call('/_fake/revenuecat/subscribers/athlete-2', {
        state: 'in grace period',
      })

      const { sent } = await call('/_fake/revenuecat/webhooks/send', {
        to: url,
        id: 'athlete-2',
      })

      expect(sent).toEqual([
        { type: 'BILLING_ISSUE', status: 200 },
        { type: 'CANCELLATION', status: 200 },
      ])
      expect(received).toHaveLength(2)
      for (const { body, signature } of received) {
        // As RevenueCat's docs tell a server to check it.
        const [, sentAt, hmac] = /^t=(\d+),v1=(\w+)$/.exec(signature) ?? []
        expect(hmac).toBe(
          createHmac('sha256', FAKE_REVENUECAT_WEBHOOK_SECRET)
            .update(`${sentAt}.${body}`)
            .digest('hex')
        )
      }
    } finally {
      server.close()
    }
  })
})
