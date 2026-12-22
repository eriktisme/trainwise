import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'

const clerk = await localClerk()
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
})

const me = (headers: Record<string, string> = {}) => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  return fetch(`${url}/v1/me`, { headers })
}

describe('sessions', () => {
  it('answers a signed-in person with their Athlete', async () => {
    const token = await clerk.sessionToken('user_2abc')

    const response = await me({ Authorization: `Bearer ${token}` })

    expect(response.status).toBe(200)
    expect(Athlete.safeParse(await response.json()).success).toBe(true)
  })

  it('refuses a request without a session', async () => {
    const response = await me()

    expect(response.status).toBe(401)
  })

  it('refuses a session that has expired', async () => {
    const token = await clerk.sessionToken('user_2abc', { expiresIn: -60 })

    const response = await me({ Authorization: `Bearer ${token}` })

    expect(response.status).toBe(401)
  })
})
