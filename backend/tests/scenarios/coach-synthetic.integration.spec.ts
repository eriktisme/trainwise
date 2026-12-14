import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { connect } from '@/domain/db/connection'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { askCoach, calling } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { inDays } from '@/tests/season-plans'

const clerk = await localClerk()
const USERS = syntheticUsers(undefined)
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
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

  it.each(Object.entries(USERS))(
    'reads the stored range and how sure it is of each Goal Event ahead, for %s',
    async (_key, userId) => {
      const { answer } = await askCoach(
        environment,
        clerk,
        userId,
        calling({ name: 'forecast', input: {} })
      )
      const stored = await asOwner(
        ownerUrl,
        `select distinct on (f.goal_event_id) f.goal_event_id as id, f.forecast
         from planning.forecasts f join athletes.athletes a on a.id = f.athlete_id
         where a.user_id = $1 order by f.goal_event_id, f.day desc`,
        [userId]
      )

      const read = (
        JSON.parse(answer) as {
          goalEvent: { id: string }
          confidence: string
          today?: unknown
          onTheDay?: unknown
        }[]
      ).map(({ goalEvent, confidence, today, onTheDay }) => ({
        id: goalEvent.id,
        confidence,
        today,
        onTheDay,
      }))
      expect(stored.length).toBeGreaterThan(0)
      expect(read.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(
        stored.map(({ id, forecast }) => ({
          id,
          confidence: forecast.confidence,
          today: forecast.today,
          onTheDay: forecast.onTheDay,
        }))
      )
    }
  )

  it('adds up the Activities it reads, so the Coach states totals it was given', async () => {
    const { answer } = await askCoach(
      environment,
      clerk,
      USERS.novice,
      calling({
        name: 'activities',
        input: { from: inDays(-13), until: inDays(0) },
      })
    )

    const { activities, totals } = JSON.parse(answer) as {
      activities: {
        sport: string
        durationSeconds: number
        trainingLoad: number
      }[]
      totals: {
        trainingLoad: number
        durationSeconds: number
        bySport: { sport: string; activities: number }[]
      }
    }
    const runs = activities.filter(({ sport }) => sport === 'running')
    expect(runs.length).toBeGreaterThan(1)
    expect(totals.trainingLoad).toBeCloseTo(
      activities.reduce((sum, { trainingLoad }) => sum + (trainingLoad ?? 0), 0)
    )
    expect(totals.durationSeconds).toBe(
      activities.reduce((sum, { durationSeconds }) => sum + durationSeconds, 0)
    )
    expect(totals.bySport).toContainEqual(
      expect.objectContaining({ sport: 'running', activities: runs.length })
    )
  })
})
