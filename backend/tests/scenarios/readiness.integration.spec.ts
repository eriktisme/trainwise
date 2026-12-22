import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordWellnessFrom } from '@/domain/contexts/wellness'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'

const clerk = await localClerk()
const DAY_MS = 24 * 60 * 60 * 1000
let environment: TestEnvironment
let worker: Connection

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
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

describe("today's Readiness", () => {
  it('reaches the phone with the week of Wellness behind it, and stays the Athlete’s own', async () => {
    // From three weeks ago to tomorrow, so the week is whole whichever side of midnight the Update lands.
    const days = Array.from({ length: 23 }, (_, i) => ({
      day: daysAgo(21 - i),
      measures: {
        'sleep duration': 26_000 + (i % 4) * 600,
        'resting heart rate': 48 + (i % 3),
        'hrv rmssd': 60 + (i % 5),
      },
    }))
    await worker.asUser('user_ready', async (user) =>
      recordWellnessFrom(
        await signIn(user),
        { provider: 'intervals', account: 'i100001' },
        {
          window: { oldest: daysAgo(21), newest: daysAgo(-1) },
          at: new Date(),
        },
        days
      )
    )

    const { readiness, wellness } = await updateOf('user_ready')
    const other = await updateOf('user_not_ready')

    const day = readiness?.day ?? ''
    expect(
      readiness?.parts.find(({ part }) => part === 'sleep')?.value
    ).toEqual(expect.any(Number))
    expect(wellness?.map((each) => each.day)).toEqual(
      Array.from({ length: 7 }, (_, i) =>
        new Date(Date.parse(day) - (6 - i) * DAY_MS).toISOString().slice(0, 10)
      )
    )
    expect(other.readiness?.parts.map(({ value }) => value)).toEqual([
      null,
      null,
      null,
      null,
    ])
    expect(other.wellness).toEqual([])
  })
})
