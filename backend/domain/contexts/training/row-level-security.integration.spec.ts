import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  activitiesOf,
  type NewActivity,
  recordActivities,
} from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

/*
 * The queries here are the buggy ones row-level security exists for, run as
 * the Worker runs them: through `asUser`, logged in as trainwise_worker.
 */
const INSUFFICIENT_PRIVILEGE = '42501'

let environment: TestEnvironment
let connection: Connection
let firstsRun: NewActivity

const run = (): NewActivity => ({
  id: uuidv7(),
  sport: 'running',
  name: 'Easy run',
  startedAt: new Date('2027-01-12T18:00:00Z'),
  durationSeconds: 2700,
  distanceMeters: 8100,
  averageHeartRate: 142,
  averagePower: null,
  trainingLoad: 41,
})

beforeAll(async () => {
  environment = await startTestEnvironment('backend', { without: ['api'] })
  const database = await migratedDatabase(environment)
  connection = await connect(database.workerUrl)
  firstsRun = run()
  await connection.asUser('user_first', async (user) =>
    recordActivities(await signIn(user), [firstsRun])
  )
  await connection.asUser('user_second', async (user) =>
    recordActivities(await signIn(user), [run()])
  )
})

afterAll(async () => {
  await connection.close()
})

describe('Activities', () => {
  it('are recorded once, however often the same ones arrive', async () => {
    const { again, activities } = await connection.asUser(
      'user_first',
      async (user) => {
        const athlete = await signIn(user)
        return {
          again: await recordActivities(athlete, [firstsRun]),
          activities: await activitiesOf(athlete),
        }
      }
    )

    expect(again).toBe(0)
    expect(activities.map((activity) => activity.id)).toEqual([firstsRun.id])
  })

  it("are only the athlete's own, from a query that forgets to filter", async () => {
    const answer = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return tx.execute(sql`select id from training.activities`)
    })

    expect(answer.rows).toHaveLength(1)
    expect(answer.rows).not.toContainEqual({ id: firstsRun.id })
  })

  it('cannot be added for another Athlete', async () => {
    const first = await connection.asUser(
      'user_first',
      async (user) => (await signIn(user)).athleteId
    )

    const refused = connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      await tx.execute(
        sql`insert into training.activities (id, athlete_id, sport, name, started_at, duration_seconds, training_load)
            values (${uuidv7()}, ${first}, 'running', 'Easy run', now(), 60, 1)`
      )
    })

    await expect(refused).rejects.toMatchObject({
      cause: { code: INSUFFICIENT_PRIVILEGE },
    })
  })
})
