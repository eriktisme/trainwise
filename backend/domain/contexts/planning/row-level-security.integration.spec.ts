import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import { approveSeasonPlan, draftSeasonPlan } from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

// None of these queries filters by athlete: they are the buggy ones row-level security exists for.
let connection: Connection
let firstsVersion: string
let firstsDraft: string

const asFirst = <T>(
  work: (athlete: Awaited<ReturnType<typeof signIn>>) => Promise<T>
) => connection.asUser('user_first', async (user) => work(await signIn(user)))

const asSecond = <T>(
  work: (athlete: Awaited<ReturnType<typeof signIn>>) => Promise<T>
) => connection.asUser('user_second', async (user) => work(await signIn(user)))

const draftAndApprove = async (athlete: Awaited<ReturnType<typeof signIn>>) => {
  const id = uuidv7()
  await setAvailability(athlete, {
    hoursPerWeek: 4,
    preferredDays: [{ day: 'saturday', times: ['morning'] }],
    doubleDays: [],
    gymAccess: false,
  })
  await draftSeasonPlan(athlete, {
    id,
    startsOn: new Date().toISOString().slice(0, 10),
  })
  await approveSeasonPlan(athlete, { id })
  return id
}

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
  firstsVersion = await asFirst(draftAndApprove)
  firstsDraft = uuidv7()
  await asFirst((athlete) =>
    draftSeasonPlan(athlete, {
      id: firstsDraft,
      startsOn: new Date().toISOString().slice(0, 10),
    })
  )
  await asSecond(draftAndApprove)
})

afterAll(async () => {
  await connection.close()
})

const codeOf = (query: Promise<unknown>): Promise<unknown> =>
  query.then(
    () => 'not refused',
    (error: unknown) =>
      Reflect.get(Reflect.get(error as object, 'cause') ?? error, 'code')
  )

describe('Season Plan Versions and approvals', () => {
  it("are only the athlete's own, from a query that forgets to filter", async () => {
    const seen = await asSecond(async ({ tx }) => ({
      versions: (
        await tx.execute<{ id: string }>(
          sql`select id from planning.season_plan_versions`
        )
      ).rows,
      approvals: (
        await tx.execute<{ id: string }>(
          sql`select version_id as id from planning.season_plan_approvals`
        )
      ).rows,
    }))

    expect(seen.versions).toHaveLength(1)
    expect(seen.approvals).toHaveLength(1)
    expect([...seen.versions, ...seen.approvals]).not.toContainEqual({
      id: firstsVersion,
    })
  })

  it("cannot approve another Athlete's Version, even under the athlete's own ID", async () => {
    const code = await asSecond(async ({ tx, athleteId }) =>
      codeOf(
        tx.execute(
          sql`insert into planning.season_plan_approvals (version_id, athlete_id) values (${firstsDraft}, ${athleteId})`
        )
      )
    )

    // The foreign key names the Athlete too, so it finds no such Version of theirs.
    expect(code).toBe('23503')
  })

  it('never change or disappear once stored', async () => {
    const codes = []
    for (const statement of [
      sql`update planning.season_plan_versions set engine_version = 'changed'`,
      sql`delete from planning.season_plan_versions`,
      sql`delete from planning.season_plan_approvals`,
    ])
      codes.push(await asFirst(({ tx }) => codeOf(tx.execute(statement))))

    expect(codes).toEqual(['42501', '42501', '42501'])
  })
})
