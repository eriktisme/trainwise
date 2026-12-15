import { describe, expect, it } from 'vitest'

import type { WebhookEvent } from '@/domain/contexts/providers'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'

import worker, { type ApiEnv } from './index'

const context = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
} as unknown as ExecutionContext

/** Sends one Activity's webhook to an API whose jobs Worker answers each try in turn, and answers the status and what was recorded. */
const sendWebhook = async (
  tries: readonly (() => Promise<number>)[]
): Promise<{ status: number; recorded: (readonly WebhookEvent[])[] }> => {
  const left = [...tries]
  const recorded: (readonly WebhookEvent[])[] = []
  const env = {
    ENVIRONMENT: 'production',
    SENTRY_DSN: '',
    INTERVALS_WEBHOOK_SECRET: LOCAL_WEBHOOK_SECRET,
    WEBHOOKS: {
      receive: async (events: readonly WebhookEvent[]) => {
        const count = await (left.shift() ?? (() => Promise.resolve(0)))()
        recorded.push(events)
        return count
      },
    },
  } as unknown as ApiEnv
  const response = await worker.fetch(
    new Request('http://api.test/providers/intervals/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: LOCAL_WEBHOOK_SECRET,
        events: [
          {
            athlete_id: 'i100001',
            type: 'ACTIVITY_UPLOADED',
            timestamp: '2027-01-12T18:00:00.000+00:00',
            activity: { id: 'i601' },
          },
        ],
      }),
    }),
    env,
    context
  )
  return { status: response.status, recorded }
}

describe("Intervals.icu's webhook", () => {
  it('is recorded when the first try fails, as while the database wakes', async () => {
    const sent = await sendWebhook([
      () => Promise.reject(new Error('Failed query: begin')),
      () => Promise.resolve(1),
    ])

    expect(sent.status).toBe(200)
    expect(sent.recorded).toHaveLength(1)
  })

  it('fails, so Intervals.icu sends it again, when the second try fails too', async () => {
    const sent = await sendWebhook([
      () => Promise.reject(new Error('Failed query: begin')),
      () => Promise.reject(new Error('still asleep')),
    ])

    expect(sent.status).toBe(500)
    expect(sent.recorded).toEqual([])
  })
})
