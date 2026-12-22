import { startTestEnvironment } from '@evandam93/dev-env'
import { type SQL, sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

import { ACCEPTED } from '../domain/command'
import { postgresCommandLedger, postgresCommandTransaction } from './postgres'

let connection: Connection
const taken = uuidv7()

// A handler running one statement, as a Command's handler does.
const attempt = (userId: string, statement: (athleteId: string) => SQL) =>
  connection.asUser(userId, async (user) =>
    postgresCommandTransaction(await signIn(user)).attempt(
      async ({ tx, athleteId }) => {
        await tx.execute(statement(athleteId))
        return ACCEPTED
      }
    )
  )

const addActivity = (
  userId: string,
  id: string,
  { startedAt = new Date().toISOString(), durationSeconds = 60 } = {}
) =>
  attempt(
    userId,
    (athleteId) =>
      sql`insert into training.activities (id, athlete_id, sport, name, started_at, duration_seconds, training_load)
          values (${id}, ${athleteId}, 'running', 'Easy run', ${startedAt}, ${durationSeconds}, 1)`
  )

const cannotBeSaved = {
  status: 'refused',
  reason: 'cannot be saved',
  message: 'TrainWise could not save this change as it was made.',
}

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
  expect(await addActivity('user_holds_the_id', taken)).toEqual(ACCEPTED)
})

afterAll(async () => {
  await connection.close()
})

describe('a record whose ID is taken', () => {
  it("is refused with the same answer whether the ID is the Athlete's own or another's", async () => {
    const own = await addActivity('user_holds_the_id', taken)
    const another = await addActivity('user_wants_the_id', taken)

    expect(own).toEqual({
      status: 'refused',
      reason: 'already exists',
      message:
        'Something with the same ID is already saved, so this change was not.',
    })
    expect(another).toEqual(own)
  })
})

describe('a record the database turns down', () => {
  it('is refused as one that cannot be saved when another unique value is taken', async () => {
    const answer = await attempt(
      'user_holds_the_id',
      () =>
        sql`insert into athletes.athletes (id, user_id, created_at)
            values (${uuidv7()}, 'user_holds_the_id', now())`
    )

    expect(answer).toEqual(cannotBeSaved)
  })

  it('is refused as one that cannot be saved when a value is malformed or breaks a rule', async () => {
    const malformed = await addActivity('user_holds_the_id', uuidv7(), {
      startedAt: 'not a time',
    })
    const breaksARule = await addActivity('user_holds_the_id', uuidv7(), {
      durationSeconds: 0,
    })

    expect(malformed).toEqual(cannotBeSaved)
    expect(breaksARule).toEqual(cannotBeSaved)
  })

  it('throws when the fault is not in what the Command carried', async () => {
    const missingTable = attempt(
      'user_holds_the_id',
      () => sql`insert into training.no_such_table values (1)`
    )

    await expect(missingTable).rejects.toThrow()
  })
})

describe('the ledger', () => {
  it('settles a Command only once, and only after claiming it', async () => {
    const id = uuidv7()
    const settleTwice = await connection
      .asUser('user_holds_the_id', async (user) => {
        const ledger = postgresCommandLedger(await signIn(user))
        await ledger.claim(id, 'noop')
        await ledger.settle(id, ACCEPTED)
        await ledger.settle(id, ACCEPTED)
      })
      .catch((error: unknown) => error)
    const settleUnclaimed = await connection
      .asUser('user_holds_the_id', async (user) =>
        postgresCommandLedger(await signIn(user)).settle(uuidv7(), ACCEPTED)
      )
      .catch((error: unknown) => error)

    expect(settleTwice).toEqual(
      new Error('A Command was settled without a claim.')
    )
    expect(settleUnclaimed).toEqual(
      new Error('A Command was settled without a claim.')
    )
  })
})
