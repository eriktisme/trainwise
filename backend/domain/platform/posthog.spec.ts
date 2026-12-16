import { describe, expect, it } from 'vitest'

import { deletePostHogPerson, PostHogRefused } from './posthog'

const SETTINGS = {
  apiUrl: 'https://posthog.test',
  projectId: '1',
  personalApiKey: 'phx_test',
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

  it('asks for a retry when PostHog is busy or failing, after the time it names or a minute', async () => {
    expect(
      await deletePostHogPerson(
        SETTINGS,
        'user_busy',
        answering(429, { 'Retry-After': '30' })
      )
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: 30 })
    expect(
      await deletePostHogPerson(SETTINGS, 'user_busy', answering(502))
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: 60 })
  })

  it('throws on a refusal of TrainWise itself, which no retry fixes', async () => {
    await expect(
      deletePostHogPerson(SETTINGS, 'user_refused', answering(403))
    ).rejects.toThrow(PostHogRefused)
  })
})
