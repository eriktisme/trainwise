import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { connect } from '@/domain/db/connection'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { askCoach, calling } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import { inDays } from '@/tests/season-plans'

const clerk = await localClerk()
const USERS = syntheticUsers(undefined)
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  const worker = await connect(database.workerUrl)
  const jobs = await connect(database.jobsUrl, { login: 'jobs' })
  try {
    await seedSyntheticAthletes({ worker, jobs }, USERS, {
      seed: 'coach',
      endsOn: new Date(),
    })
  } finally {
    await worker.close()
    await jobs.close()
  }
})

describe('the Coach, for each Synthetic Athlete', () => {
  it.each(Object.entries(USERS))(
    'reads every Workout of next Week with the reasons the Training Engine recorded, for %s',
    async (_key, userId) => {
      const { answer } = await askCoach(
        environment,
        clerk,
        userId,
        calling({ name: 'week', input: { day: inDays(7) } })
      )

      const { workouts } = JSON.parse(answer) as {
        workouts: { reasons: unknown[] }[]
      }
      expect(workouts.length).toBeGreaterThan(0)
      for (const workout of workouts)
        expect(workout.reasons.length).toBeGreaterThan(0)
    }
  )
})
