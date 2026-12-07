import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

import { ACCEPTED } from '../domain/command'
import { postgresCommandTransaction } from './postgres'

let connection: Connection
const taken = uuidv7()

// A handler adding a record by an ID it was given, as a Command's handler does.
const addActivity = (userId: string, id: string) =>
  connection.asUser(userId, async (user) =>
    postgresCommandTransaction(await signIn(user)).attempt(
      async ({ tx, athleteId }) => {
        await tx.execute(
          sql`insert into training.activities (id, athlete_id, sport, name, started_at, duration_seconds, training_load)
              values (${id}, ${athleteId}, 'running', 'Easy run', now(), 60, 1)`
        )
        return ACCEPTED
      }
    )
  )

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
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
