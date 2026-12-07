import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { ErasedAccount, ErasureRefusal } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ;({ ownerUrl, workerUrl } = await migratedDatabase(environment))
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
})

const erase = (userId: string) =>
  athletes.as(userId, '/v1/me', { method: 'DELETE' })

const athleteOf = (userId: string) =>
  asOwner(ownerUrl, 'select id from athletes.athletes where user_id = $1', [
    userId,
  ])

const connectionOf = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select provider from providers.connections where athlete_id = $1',
    [athleteId]
  )

const clerkDeleted = async () =>
  ((await athletes.fake('/_fake/clerk/deleted')) as { deleted: string[] })
    .deleted

describe('erasing an account that fails part-way', () => {
  it('deletes nothing while Intervals.icu cannot revoke the token, and the same request again finishes', async () => {
    const connection = await athletes.connectAs('user_intervals_down')
    await athletes.importEnded(connection)
    await athletes.fake('/_fake/revocations/fail', { status: 503, times: 1 })

    const first = await erase('user_intervals_down')
    const kept = await connectionOf(connection.athleteId)
    const second = await erase('user_intervals_down')

    expect(first.status).toBe(503)
    expect(first.headers.get('Retry-After')).toBe('60')
    expect(ErasureRefusal.parse(await first.json())).toEqual({
      error: 'unavailable',
    })
    expect(kept).toEqual([{ provider: 'intervals.icu' }])
    expect(second.status).toBe(200)
    expect(ErasedAccount.parse(await second.json())).toEqual({
      status: 'erased',
    })
    expect(await connectionOf(connection.athleteId)).toEqual([])
    expect(await athleteOf('user_intervals_down')).toEqual([])
    expect(await clerkDeleted()).toContain('user_intervals_down')
  })

  it('finishes at Clerk on a retry once the rows are already gone, without making the Athlete again', async () => {
    await athletes.as('user_clerk_down', '/v1/me')
    await athletes.fake('/_fake/clerk/fail', { status: 503, times: 1 })

    const first = await erase('user_clerk_down')
    const between = await athleteOf('user_clerk_down')
    const second = await erase('user_clerk_down')

    expect(first.status).toBe(503)
    expect(between).toEqual([])
    expect(second.status).toBe(200)
    expect(await athleteOf('user_clerk_down')).toEqual([])
    expect(await clerkDeleted()).toContain('user_clerk_down')
  })
})

describe('a Synthetic Athlete', () => {
  it('is refused, and keeps both its Athlete and its User', async () => {
    const worker = await connect(workerUrl)
    try {
      await worker.asUser('user_synthetic_erase', addSyntheticAthlete)
    } finally {
      await worker.close()
    }

    const response = await erase('user_synthetic_erase')

    expect(response.status).toBe(403)
    expect(ErasureRefusal.parse(await response.json())).toEqual({
      error: 'synthetic athlete',
    })
    expect(await athleteOf('user_synthetic_erase')).toHaveLength(1)
    expect(await clerkDeleted()).not.toContain('user_synthetic_erase')
  })
})
