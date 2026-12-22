import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { askCoach } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import { objectiveLines } from '@/tests/logs'
import { countedBy } from '@/tests/objectives'

const clerk = await localClerk()
let environment: TestEnvironment
let workerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  workerUrl = (await migratedDatabase(environment)).workerUrl
})

describe('a turn of the Coach', () => {
  it("ends in an answer, or counts against Grafana's objective of the Coach answering", async () => {
    const user = 'user_coach_objective'
    const outcomes = []
    for (const text of ['Hello', 'refuse'])
      outcomes.push(
        (await askCoach(environment, clerk, user, text)).events.at(-1)
      )
    const worker = await connect(workerUrl)
    const { athleteId } = await worker
      .asUser(user, signIn)
      .finally(() => worker.close())

    expect(outcomes).toEqual(
      ['answered', 'declined'].map((outcome) => ({ type: 'done', outcome }))
    )
    const lines = await objectiveLines(
      'api',
      'coach answered',
      (line) => line.athleteId === athleteId,
      2
    )
    expect(await countedBy(environment, 'coach_answers', lines)).toEqual({
      good: 1,
      bad: 1,
    })
  })
})
