import { describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'

import worker, { type ApiEnv } from './index'

const clerk = await localClerk()

const context = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
} as unknown as ExecutionContext

// Without a session, so a route the environment allows answers 401 and one it refuses 404.
const postNoop = async (environment: string | undefined): Promise<number> => {
  const env = {
    ENVIRONMENT: environment,
    DATABASE_URL: '',
    SENTRY_DSN: '',
    CLERK_JWT_KEY: clerk.jwtKey,
    CLERK_ISSUER: clerk.issuer,
  } as unknown as ApiEnv
  const response = await worker.fetch(
    new Request('http://api.test/v1/noop', { method: 'POST' }),
    env,
    context
  )
  return response.status
}

describe('the message that does nothing', () => {
  it('can be recorded only in the local environment', async () => {
    expect(await postNoop('local')).toBe(401)
    for (const environment of ['production', 'preview', '', undefined])
      expect(await postNoop(environment)).toBe(404)
  })
})
