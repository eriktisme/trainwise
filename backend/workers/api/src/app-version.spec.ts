import { describe, expect, it, vi } from 'vitest'

import { APP_VERSION_HEADER } from '@repo/contracts'

import { localClerk } from '@/tests/clerk'

import worker, { type ApiEnv } from './index'

const clerk = await localClerk()

/** The status a signed-out request gets, and the version its log line names. */
const ask = async (headers: Record<string, string>) => {
  const lines = vi.spyOn(console, 'log').mockImplementation(() => undefined)
  const response = await worker.fetch(
    new Request('http://api.test/v1/updates', { headers }),
    {
      ENVIRONMENT: 'production',
      DATABASE_URL: '',
      SENTRY_DSN: '',
      CLERK_JWT_KEY: clerk.jwtKey,
      CLERK_ISSUER: clerk.issuer,
    } as unknown as ApiEnv,
    {
      waitUntil: () => {},
      passThroughOnException: () => {},
      props: {},
    } as unknown as ExecutionContext
  )
  const answered = lines.mock.calls
    .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
    .find(({ event }) => event === 'request answered')
  // Restored for each request, so the next one never reads this one's line.
  lines.mockRestore()
  return { status: response.status, appVersion: answered?.appVersion }
}

describe("the app's version", () => {
  it('is logged with each request, so the versions in use can be counted', async () => {
    expect(await ask({ [APP_VERSION_HEADER]: '1.4.0+12' })).toEqual({
      status: 401,
      appVersion: '1.4.0+12',
    })
  })

  it('changes nothing and is not logged when it is missing or not a version', async () => {
    const without = { status: 401, appVersion: undefined }
    expect(await ask({})).toEqual(without)
    for (const sent of [
      '',
      '1.4.0',
      'sam@example.com',
      '1.4.0+12 iPhone17,1',
      `1.4.0+${'1'.repeat(200)}`,
    ])
      expect(await ask({ [APP_VERSION_HEADER]: sent })).toEqual(without)
  })
})
