import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  CheckInQuestion,
  TIME_ZONE_HEADER,
  UpdatePage,
  Weekday,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import { recordWellnessFrom } from '@/domain/contexts/wellness'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  command,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'

const USER = 'user_checks_in'
const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection

// In UTC, so the Athlete's day is the day the plan starts.
const update = async (userId = USER) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
      [TIME_ZONE_HEADER]: 'UTC',
    },
  })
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
    // Today alone, with four weeks of running behind it, so today holds the long run.
    await setAvailability(athlete, {
      hoursPerWeek: 6,
      preferredDays: [
        {
          day: Weekday.parse(
            new Date()
              .toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' })
              .toLowerCase()
          ),
          times: ['morning', 'evening'],
        },
      ],
      doubleDays: [],
      gymAccess: false,
    })
    await recordActivities(
      athlete,
      Array.from({ length: 28 }, (_, i) => ({
        id: uuidv7(),
        sport: 'running' as const,
        name: 'Run',
        startedAt: new Date(`${inDays(-1 - i)}T07:00:00Z`),
        durationSeconds: 2400,
        distanceMeters: null,
        averageHeartRate: null,
        averagePower: null,
        trainingLoad: 30,
      }))
    )
    const plan = uuidv7()
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    // Three usual weeks, then an HRV a little low this morning: one part off, which an answer could tip.
    await recordWellnessFrom(
      athlete,
      { provider: 'intervals', account: 'i100001' },
      { window: { oldest: inDays(-21), newest: today() }, at: new Date() },
      Array.from({ length: 22 }, (_, i) => ({
        day: inDays(i - 21),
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
  it('reaches the phone once the app opens, and its answers move today’s Readiness', async () => {
    const before = await update()
    const questions = before.checkIn?.questions ?? []

    const answers = await sendCommands(environment, clerk, USER, [
      command('recordCheckIn', {
        day: today(),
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
        day: today(),
        answers: [{ question: 'energy', answer: 'usual' }],
      }),
    ])

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'check-in not found',
    })
  })
})
