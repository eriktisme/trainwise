import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import { recordMessage } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

const INSUFFICIENT_PRIVILEGE = '42501'

let environment: TestEnvironment
let ownerUrl: string
let worker: Connection
let jobs: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
  const address = environment.services.postgres?.address ?? ''
  jobs = await connect(localJobsUrl(address))
})

afterAll(async () => {
  await worker.close()
  await jobs.close()
})

const codeOf = (error: unknown): unknown =>
  Reflect.get(
    error instanceof Error && error.cause instanceof Error
      ? error.cause
      : (error as object),
    'code'
  )

const run = () => ({
  id: uuidv7(),
  sport: 'running' as const,
  name: 'Easy run',
  startedAt: new Date('2027-01-12T18:00:00Z'),
  durationSeconds: 2700,
  distanceMeters: 8100,
  averageHeartRate: 142,
  averagePower: null,
  trainingLoad: 41,
})

describe('a message', () => {
  it('is recorded with the change it announces, and rolled back with it', async () => {
    await worker
      .asUser('user_rolled_back', async (user) => {
        const athlete = await signIn(user)
        await recordActivities(athlete, [run()])
        await recordMessage(athlete, { type: 'noop', payload: {} })
        throw new Error('The request failed after both writes.')
      })
      .catch(() => {})
    const kept = await worker.asUser('user_kept', async (user) => {
      const athlete = await signIn(user)
      await recordActivities(athlete, [run()])
      await recordMessage(athlete, { type: 'noop', payload: {} })
      return athlete.athleteId
    })

    const messages = await asOwner(
      ownerUrl,
      'select athlete_id from outbox.messages'
    )
    expect(messages).toEqual([{ athlete_id: kept }])
  })

  it('cannot be added for another Athlete, or read back, by a request', async () => {
    const other = await worker.asUser(
      'user_other',
      async (user) => (await signIn(user)).athleteId
    )

    const forOther = await worker
      .asUser('user_sender', async (user) => {
        await signIn(user)
        await user.tx.execute(
          sql`insert into outbox.messages (id, athlete_id, type, payload) values (${uuidv7()}, ${other}, 'noop', '{}')`
        )
      })
      .catch(codeOf)
    const read = await worker
      .asUser('user_sender', async (user) => {
        await signIn(user)
        await user.tx.execute(sql`select id from outbox.messages`)
      })
      .catch(codeOf)

    expect(forOther).toBe(INSUFFICIENT_PRIVILEGE)
    expect(read).toBe(INSUFFICIENT_PRIVILEGE)
  })

  it('says whether it was new, though a request cannot read it back', async () => {
    const id = uuidv7()
    const answers = await worker.asUser(
      'user_recording_twice',
      async (user) => {
        const athlete = await signIn(user)
        return [
          await recordMessage(athlete, { type: 'noop', payload: {}, id }),
          await recordMessage(athlete, { type: 'noop', payload: {}, id }),
        ]
      }
    )

    expect(answers).toEqual([true, false])
  })
})

describe("the jobs Worker's login", () => {
  it('reaches the outbox only inside a transaction that takes the relay role', async () => {
    const outside = await jobs
      .asRelay(async (tx) => {
        await tx.execute(sql`reset role`)
        await tx.execute(sql`select id from outbox.messages`)
      })
      .catch(codeOf)
    const inside = await jobs.asRelay((tx) =>
      tx.execute<{ count: number }>(
        sql`select count(*)::int as count from outbox.messages`
      )
    )

    expect(outside).toBe(INSUFFICIENT_PRIVILEGE)
    expect(inside.rows).toHaveLength(1)
  })

  it("cannot read an Athlete's training, even as the relay", async () => {
    const read = await jobs
      .asRelay((tx) => tx.execute(sql`select id from training.activities`))
      .catch(codeOf)

    expect(read).toBe(INSUFFICIENT_PRIVILEGE)
  })
})
