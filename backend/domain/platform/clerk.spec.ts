import { describe, expect, it } from 'vitest'

import { deleteClerkUser } from './clerk'

const SETTINGS = { apiUrl: 'https://clerk.test', secretKey: 'sk_test' }

const answering =
  (status: number, headers: Record<string, string> = {}): typeof fetch =>
  async () =>
    new Response(null, { status, headers })

describe('deleting a User at Clerk', () => {
  it('counts a User Clerk no longer has as deleted, so a retry finishes', async () => {
    expect(
      await deleteClerkUser(SETTINGS, 'user_gone', answering(404))
    ).toEqual({ outcome: 'deleted' })
  })

  it('asks for a retry when Clerk is busy or failing, after the time it names', async () => {
    expect(
      await deleteClerkUser(
        SETTINGS,
        'user_busy',
        answering(429, { 'Retry-After': '30' })
      )
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: 30 })
    expect(
      await deleteClerkUser(SETTINGS, 'user_busy', answering(503))
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: undefined })
  })

  it('names a refusal of TrainWise itself, which no retry fixes, apart from a failure', async () => {
    for (const status of [401, 403, 422])
      expect(
        await deleteClerkUser(SETTINGS, 'user_refused', answering(status))
      ).toEqual({ outcome: 'refused', status })
  })
})
