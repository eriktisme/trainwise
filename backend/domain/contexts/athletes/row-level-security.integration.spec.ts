import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

/*
 * Row-level security is the wall behind the code, so these queries are the
 * buggy ones it exists for: none filters by athlete. They run through the
 * code the API Worker runs, `connect` and `asUser`, logged in as the Worker is
 * locally, as the server's superuser, which would see every row without it.
 */
let environment: TestEnvironment
let connection: Connection
let first: string
let second: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', { without: ['api'] })
  connection = await connect(await migratedDatabase(environment))
  first = await connection.asUser('user_first', async (user) => {
    const scope = await signIn(user)
    return scope.athleteId
  })
  second = await connection.asUser('user_second', async (user) => {
    const scope = await signIn(user)
    return scope.athleteId
  })
})

afterAll(async () => {
  await connection.close()
})

const idsOf = (result: { rows: Record<string, unknown>[] }): unknown[] =>
  result.rows.map((row) => row.id)

describe('row-level security', () => {
  it('answers a second athlete asking for the first one with not found', async () => {
    const answer = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return tx.execute(
        sql`select id from athletes.athletes where id = ${first}`
      )
    })

    expect(answer.rows).toEqual([])
  })

  it('shows an athlete only their own rows, from a query that forgets to filter', async () => {
    const answers = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return {
        athletes: await tx.execute(sql`select id from athletes.athletes`),
        profiles: await tx.execute(
          sql`select athlete_id as id from athletes.athlete_profiles`
        ),
      }
    })

    expect(idsOf(answers.athletes)).toEqual([second])
    expect(idsOf(answers.profiles)).toEqual([second])
  })

  it("refuses a second athlete changing the first one's rows", async () => {
    const changed = await connection.asUser('user_second', async (user) => {
      const { tx } = await signIn(user)
      return tx.execute(
        sql`update athletes.athlete_profiles set created_at = now() where athlete_id = ${first}`
      )
    })

    expect(changed.rowCount).toBe(0)
  })

  it('forgets the athlete when the transaction ends, on the same connection', async () => {
    await connection.asUser('user_first', signIn)

    const seen = await connection.asUser('user_without_athlete', (user) =>
      user.tx.execute(
        sql`select athlete_id as id from athletes.athlete_profiles`
      )
    )

    expect(seen.rows).toEqual([])
  })
})
