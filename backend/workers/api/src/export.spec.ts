import { describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'

import { app } from './app'
import { EXPORT_PATH } from './export'
import worker, { type ApiEnv } from './index'

const clerk = await localClerk()

const context = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
} as unknown as ExecutionContext

// No database: a token refused before any route runs never reaches one.
const env = {
  ENVIRONMENT: 'local',
  DATABASE_URL: '',
  SENTRY_DSN: '',
  CLERK_JWT_KEY: clerk.jwtKey,
  CLERK_ISSUER: clerk.issuer,
} as unknown as ApiEnv

// Well formed, so only the route decides; the User is `user_exporting`, in base64url.
const TOKEN = `tw_export.dXNlcl9leHBvcnRpbmc.${'a'.repeat(43)}`

const pathFor = (route: string): string =>
  route.replace(/:[^/]+/g, 'x').replace(/\*/g, 'x')

describe('an Export Token', () => {
  it('is refused by every route but reading the Export, before the route runs', async () => {
    const routes = app.routes
      .filter(({ path, method }) => path.startsWith('/v1/') && method !== 'ALL')
      .filter(({ path, method }) => !(method === 'GET' && path === EXPORT_PATH))

    const answered = await Promise.all(
      routes.map(async ({ method, path }) => {
        const response = await worker.fetch(
          new Request(`http://api.test${pathFor(path)}`, {
            method,
            headers: { Authorization: `Bearer ${TOKEN}` },
          }),
          env,
          context
        )
        return { method, path, status: response.status }
      })
    )

    // The Commands, the Coach, the Scenarios and the Export Token's own routes among them.
    expect(routes.length).toBeGreaterThan(10)
    expect(answered.filter(({ status }) => status !== 401)).toEqual([])
  })
})
