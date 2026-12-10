import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordWellnessFrom } from '@/domain/contexts/wellness'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

const clerk = await localClerk()
const DAY_MS = 24 * 60 * 60 * 1000
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string

// No Time-Zone header, so the Athlete's day is the UTC day.
const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10)

const updateOf = async (userId: string) =>
  UpdatePage.parse(
    await (
      await fetch(`${environment.services.api?.url}/v1/updates`, {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
        },
      })
    ).json()
  )

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

describe("today's Readiness", () => {
  it('reaches the phone with the week of Wellness behind it, judged against the usual range, and stays the Athlete’s own', async () => {
    // Three usual weeks, and this morning's resting heart rate well above them.
    const days = Array.from({ length: 21 }, (_, ago) => ({
      day: daysAgo(ago),
      measures: {
        'sleep duration': 26_000 + (ago % 4) * 600,
        'resting heart rate': ago === 0 ? 60 : 48 + (ago % 3),
        'hrv rmssd': 60 + (ago % 5),
      },
    }))
    const athleteId = await worker.asUser('user_ready', async (user) => {
      const athlete = await signIn(user)
      await recordWellnessFrom(
        athlete,
        { provider: 'intervals', account: 'i100001' },
        { window: { oldest: daysAgo(20), newest: daysAgo(0) }, at: new Date() },
        days
      )
      return athlete.athleteId
    })

    const { readiness, wellness } = await updateOf('user_ready')
    const other = await updateOf('user_not_ready')

    expect(readiness).toMatchObject({
      day: daysAgo(0),
      judgement: 'go-easier',
      reasons: [{ code: 'far-off', params: { part: 'resting-heart-rate' } }],
    })
    expect(wellness?.map(({ day }) => day)).toEqual(
      Array.from({ length: 7 }, (_, i) => daysAgo(6 - i))
    )
    expect(
      await asOwner(
        ownerUrl,
        `select engine_version from wellness.readiness where athlete_id = $1`,
        [athleteId]
      )
    ).toHaveLength(1)
    expect(other.readiness).toMatchObject({ judgement: null })
    expect(other.readiness?.parts.map(({ value }) => value)).toEqual([
      null,
      null,
      null,
      null,
    ])
    expect(other.wellness).toEqual([])
  })
})
