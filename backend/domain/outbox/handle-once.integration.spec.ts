import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { connect, type Connection } from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import { type Handler, handleOnce, type QueuedMessage } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'

let first: Connection
let second: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  await migratedDatabase(environment)
  const jobsUrl = localJobsUrl(environment.services.postgres?.address ?? '')
  first = await connect(jobsUrl)
  second = await connect(jobsUrl)
})

afterAll(async () => {
  await first.close()
  await second.close()
})

const aMessage = (): QueuedMessage => ({
  id: uuidv7(),
  type: 'noop',
  athleteId: uuidv7(),
  payload: {},
})

// Slow enough that a second delivery arrives while the first is still running.
const countingHandler = (): { handle: Handler; runs: () => number } => {
  let runs = 0
  return {
    handle: async () => {
      runs += 1
      await new Promise((resolve) => setTimeout(resolve, 100))
    },
    runs: () => runs,
  }
}

describe('a message delivered twice', () => {
  it('is handled once when the deliveries come one after the other', async () => {
    const message = aMessage()
    const counter = countingHandler()

    const outcomes = [
      await handleOnce(first, message, counter.handle),
      await handleOnce(second, message, counter.handle),
    ]

    expect(outcomes).toEqual(['handled', 'duplicate'])
    expect(counter.runs()).toBe(1)
  })

  it('is handled once when the deliveries come at the same time', async () => {
    const message = aMessage()
    const counter = countingHandler()

    const outcomes = await Promise.all([
      handleOnce(first, message, counter.handle),
      handleOnce(second, message, counter.handle),
    ])

    expect(outcomes.toSorted()).toEqual(['duplicate', 'handled'])
    expect(counter.runs()).toBe(1)
  })
})
