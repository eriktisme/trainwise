import { describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'

import worker, { type ApiEnv } from './index'

const clerk = await localClerk()

const context = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
} as unknown as ExecutionContext

// An invalid body answers 400 before the database, so whatever the limiter decides is all that varies.
const connectWith = async (limit: () => Promise<RateLimitOutcome>) => {
  const env = {
    ENVIRONMENT: 'production',
    CLERK_JWT_KEY: clerk.jwtKey,
    CLERK_ISSUER: clerk.issuer,
    INTERVALS_LIMIT: { limit },
  } as unknown as ApiEnv
  const response = await worker.fetch(
    new Request('http://api.test/v1/providers/intervals', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${await clerk.sessionToken('user_budgeted')}`,
      },
      body: 'not json',
    }),
    env,
    context
  )
  return response.status
}

describe('a budget', () => {
  it('turns a request away once spent, and lets it through when the limiter fails', async () => {
    expect(await connectWith(async () => ({ success: false }))).toBe(429)
    expect(
      await connectWith(async () => {
        throw new Error('rate limiting unavailable')
      })
    ).toBe(400)
  })
})
