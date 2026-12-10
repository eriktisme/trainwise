import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  CheckInQuestion,
  FOREGROUND_PARAMETER,
  TIME_ZONE_HEADER,
  UpdatePage,
} from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordWellnessFrom } from '@/domain/contexts/wellness'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  command,
  daysFrom,
  longRunOn,
  sendCommands,
  today,
} from '@/tests/season-plans'

// Pinned once, so a run across midnight in UTC still answers the day it set up.
const DAY = today()
const USER = 'user_checks_in'
const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection

// In UTC, so the Athlete's day is the day the plan starts.
const update = async (userId = USER) => {
  const response = await fetch(
    `${environment.services.api?.url}/v1/updates?${FOREGROUND_PARAMETER}=1`,
    {
      headers: {
        Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
        [TIME_ZONE_HEADER]: 'UTC',
      },
    }
  )
  return UpdatePage.parse(await response.json())
}

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  worker = await connect((await migratedDatabase(environment)).workerUrl)
  await worker.asUser(USER, async (user) => {
    const athlete = await signIn(user)
    await longRunOn(athlete, DAY)
    // Three usual weeks, then an HRV a little low this morning: one part off, which an answer could tip.
    await recordWellnessFrom(
      athlete,
      { provider: 'intervals', account: 'i100001' },
      { window: { oldest: daysFrom(DAY, -21), newest: DAY }, at: new Date() },
      Array.from({ length: 22 }, (_, i) => ({
        day: daysFrom(DAY, i - 21),
        measures: {
          'sleep duration': i === 21 ? 26_900 : 26_000 + (i % 4) * 600,
          'resting heart rate': i === 21 ? 49 : 48 + (i % 3),
          'hrv rmssd': i === 21 ? 58 : 60 + (i % 5),
        },
      }))
    )
  })
})

afterAll(async () => {
  await worker.close()
})

describe("today's Check-in", () => {
  it('reaches the phone when the app opens in front, and its answers move today’s Readiness', async () => {
    const before = await update()
    const questions = before.checkIn?.questions ?? []

    const answers = await sendCommands(environment, clerk, USER, [
      command('recordCheckIn', {
        day: before.checkIn?.day ?? DAY,
        answers: questions.map((question) => ({
          question: CheckInQuestion.parse(question),
          answer: 'worse' as const,
        })),
      }),
    ])
    const after = await update()

    expect(questions).toContain('perceived-readiness')
    expect(answers).toMatchObject([{ status: 'accepted' }])
    expect(after.checkIn?.answers).toHaveLength(questions.length)
    expect(after.readiness?.judgement).not.toBe(before.readiness?.judgement)
    expect(
      after.readiness?.parts.find(({ part }) => part === 'perceived-readiness')
    ).toMatchObject({ answer: 'worse' })
  })

  it('is no one else’s to answer', async () => {
    const [answer] = await sendCommands(environment, clerk, 'user_not_asked', [
      command('recordCheckIn', {
        day: DAY,
        answers: [{ question: 'energy', answer: 'usual' }],
      }),
    ])

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'check-in not found',
    })
  })
})
