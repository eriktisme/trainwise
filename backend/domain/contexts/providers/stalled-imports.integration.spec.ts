import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { postgresAthletesImports } from './adapters/imports-postgres'
import { failStalledImports } from './index'

const HOUR_MS = 60 * 60 * 1000
const NOW = new Date('2027-01-12T18:00:00Z')

let environment: TestEnvironment
let ownerUrl: string
let api: Connection
let jobs: JobsConnection

const startedImport = async (userId: string, advancedHoursAgo: number) => {
  const athleteId = await api.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await postgresAthletesImports(athlete, 'intervals.icu').start(NOW)
    return athlete.athleteId
  })
  await asOwner(
    ownerUrl,
    'update providers.imports set advanced_at = $2 where athlete_id = $1',
    [athleteId, new Date(NOW.getTime() - advancedHoursAgo * HOUR_MS)]
  )
  return athleteId
}

const statusOf = async (athleteId: string) =>
  (
    await asOwner(
      ownerUrl,
      'select status from providers.imports where athlete_id = $1',
      [athleteId]
    )
  )[0]?.status as unknown

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
  jobs = await connect(
    localJobsUrl(environment.services.postgres?.address ?? ''),
    { login: 'jobs' }
  )
})

afterAll(async () => {
  await api.close()
  await jobs.close()
})

describe('the hourly sweep of Imports', () => {
  it('calls an Import failed once it has not moved for two hours, and leaves a moving one running', async () => {
    const stalled = await startedImport('user_stalled', 3)
    const moving = await startedImport('user_moving', 1)

    const failed = await failStalledImports(jobs, NOW)

    expect(failed).toBe(1)
    expect(await statusOf(stalled)).toBe('failed')
    expect(await statusOf(moving)).toBe('running')
  })
})
