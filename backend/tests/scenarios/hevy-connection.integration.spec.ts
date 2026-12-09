import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete, HevyConnection } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { rowsOf } from '@/tests/erasure'
import { FAKE_HEVY_KEY } from '@/tests/fake-intervals/hevy'
import { importing } from '@/tests/importing'
import { asOwner } from '@/tests/jobs'

const LIFTER = 'user_lifting_in_hevy'
const OTHER = 'user_next_door'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
})

const hevy = async (
  userId: string,
  method: 'GET' | 'PUT' | 'DELETE',
  apiKey?: string
) => {
  const response = await athletes.as(userId, '/v1/providers/hevy', {
    method,
    body: apiKey === undefined ? undefined : JSON.stringify({ apiKey }),
  })
  return { status: response.status, body: await response.json() }
}

describe('connecting Hevy with an API key', () => {
  it('connects with a key Hevy knows, says so of one it does not, and shows neither to another Athlete', async () => {
    expect(await hevy(LIFTER, 'PUT', 'not-a-hevy-key')).toEqual({
      status: 409,
      body: { error: 'refused' },
    })
    const connected = await hevy(LIFTER, 'PUT', FAKE_HEVY_KEY)
    expect(connected.status).toBe(200)
    expect(HevyConnection.parse(connected.body).status).toBe('connected')

    expect((await hevy(OTHER, 'GET')).body).toEqual({ status: 'not connected' })
    // Another Athlete's disconnect reaches only their own, which is none.
    expect((await hevy(OTHER, 'DELETE')).body).toEqual({
      status: 'not connected',
    })
    expect((await hevy(LIFTER, 'GET')).body).toMatchObject({
      status: 'connected',
    })
  })

  it('keeps the key sealed, and erasing the account leaves none of it behind', async () => {
    await hevy(LIFTER, 'PUT', FAKE_HEVY_KEY)
    const { id } = Athlete.parse(
      await (await athletes.as(LIFTER, '/v1/me')).json()
    )
    const [stored] = await asOwner(
      ownerUrl,
      `select sealed_access_token from providers.connections where athlete_id = $1 and provider = 'hevy'`,
      [id]
    )
    expect(stored?.sealed_access_token).toMatch(/^v1\./)
    expect(stored?.sealed_access_token).not.toContain(FAKE_HEVY_KEY)

    const erased = await athletes.as(LIFTER, '/v1/me', { method: 'DELETE' })
    expect(erased.status).toBe(200)
    const left = await rowsOf(ownerUrl, id, [])
    expect(left['providers.connections']).toBe(0)
    expect(left['providers.hevy_routines']).toBe(0)
  })
})
