import { describe, expect, it } from 'vitest'

import {
  capturePostHogEvent,
  deletePostHogPerson,
  PostHogRefused,
} from './posthog'

const SETTINGS = {
  apiUrl: 'https://posthog.test',
  projectId: '1',
  personalApiKey: 'phx_test',
  captureUrl: 'https://capture.posthog.test',
  projectKey: 'phc_test',
}

const answering =
  (status: number, headers: Record<string, string> = {}): typeof fetch =>
  async () =>
    new Response(null, { status, headers })

describe('deleting a PostHog person', () => {
  it('skips the call without a key, as locally', async () => {
    const unreachable: typeof fetch = async () => {
      throw new Error('PostHog was called.')
    }

    expect(
      await deletePostHogPerson(
        { ...SETTINGS, personalApiKey: '' },
        'user_local',
        unreachable
      )
    ).toEqual({ outcome: 'skipped' })
  })

  it('asks for a retry when PostHog is busy or failing, after the time it names, or as the caller waits when it names none', async () => {
    expect(
      await deletePostHogPerson(
        SETTINGS,
        'user_busy',
        answering(429, { 'Retry-After': '30' })
      )
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: 30 })
    expect(
      await deletePostHogPerson(SETTINGS, 'user_busy', answering(502))
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: undefined })
  })

  it('throws on a refusal of TrainWise itself, which no retry fixes', async () => {
    await expect(
      deletePostHogPerson(SETTINGS, 'user_refused', answering(403))
    ).rejects.toThrow(PostHogRefused)
  })
})

describe('sending PostHog an event', () => {
  it('sends it with the project key, its own uuid and time, and GeoIP off', async () => {
    const sent: { url: string; body: unknown }[] = []
    const recording: typeof fetch = async (url, init) => {
      const request = new Request(url, init)
      sent.push({ url: request.url, body: await request.json() })
      return new Response(null, { status: 200 })
    }

    const capture = await capturePostHogEvent(
      SETTINGS,
      {
        event: 'week_closed',
        distinctId: 'user_kept',
        uuid: '0190a1b2-0000-5000-8000-000000000000',
        timestamp: new Date('2026-12-14T04:00:00Z'),
        properties: { kept: true },
      },
      recording
    )

    expect(capture).toEqual({ outcome: 'sent' })
    expect(sent).toEqual([
      {
        url: 'https://capture.posthog.test/i/v0/e/',
        body: {
          api_key: 'phc_test',
          event: 'week_closed',
          distinct_id: 'user_kept',
          uuid: '0190a1b2-0000-5000-8000-000000000000',
          timestamp: '2026-12-14T04:00:00.000Z',
          properties: { kept: true, $geoip_disable: true },
        },
      },
    ])
  })
})
