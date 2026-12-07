import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'

const clerk = await localClerk()
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
})

const me = async (userId: string): Promise<Athlete> => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  const token = await clerk.sessionToken(userId)
  const response = await fetch(`${url}/v1/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  expect(response.status).toBe(200)
  return Athlete.parse(await response.json())
}

describe('the signed-in Athlete', () => {
  it('is made on the first request, and is the same one on every later request', async () => {
    const first = await me('user_first_request')

    const later = await me('user_first_request')

    expect(later).toEqual(first)
  })

  it('is made once when the first requests arrive together', async () => {
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => me('user_many_devices'))
    )

    expect(new Set(answers.map((athlete) => athlete.id)).size).toBe(1)
  })

  it('is a different Athlete for every User', async () => {
    const erik = await me('user_erik')

    const someoneElse = await me('user_someone_else')

    expect(someoneElse.id).not.toBe(erik.id)
  })
})
