import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addSyntheticAthlete,
  asRealAthlete,
  signIn,
} from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import { migratedDatabase } from '@/tests/database'

let environment: TestEnvironment
let api: Connection
let jobs: JobsConnection
let real: string
let synthetic: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  api = await connect(database.workerUrl)
  jobs = await connect(
    localJobsUrl(environment.services.postgres?.address ?? ''),
    { login: 'jobs' }
  )
  real = await api.asUser(
    'user_real',
    async (user) => (await signIn(user)).athleteId
  )
  synthetic = await api.asUser('user_synthetic', async (user) => {
    const added = await addSyntheticAthlete(user)
    if (added.outcome === 'real athlete') throw new Error('Not synthetic.')
    return added.bound.athleteId
  })
})

afterAll(async () => {
  await api.close()
  await jobs.close()
})

// Never run: it only has to type-check, and fails type-checking once the jobs login can act for a User directly.
export const jobsActOnlyThroughAsRealAthlete = async (
  connection: JobsConnection
) => {
  // @ts-expect-error The jobs login acts for an Athlete only through asRealAthlete.
  await connection.asUser('user_real', async () => {})
}

describe('acting for a real Athlete from a job', () => {
  it('acts for a real Athlete as a request from them would', async () => {
    const acted = await asRealAthlete(jobs, real, async (athlete) => athlete)

    expect(acted?.athleteId).toBe(real)
  })

  it('never acts for a Synthetic Athlete, and runs nothing for one', async () => {
    let ran = false

    const acted = await asRealAthlete(jobs, synthetic, async () => {
      ran = true
      return 'acted'
    })

    expect(acted).toBeUndefined()
    expect(ran).toBe(false)
  })

  it('erases an Athlete only for their own User, so a mixed-up ID erases no one', async () => {
    let ran = false

    const acted = await asRealAthlete(
      jobs,
      real,
      async () => {
        ran = true
        return 'erased'
      },
      'user_someone_else'
    )

    expect(acted).toBeUndefined()
    expect(ran).toBe(false)
  })
})
