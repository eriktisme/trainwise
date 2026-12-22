import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  closeWeeks,
  currentSeasonPlanOf,
  draftProposal,
  draftSeasonPlan,
  forecastsOf,
  keyedWorkoutsOf,
  keptWeeksOf,
  reportPain,
  updateForecasts,
} from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { halfMarathon } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

// None of these queries filters by athlete: they are the buggy ones row-level security exists for.
let connection: Connection
let firstsVersion: string
let firstsDraft: string
let firstsProposal: string
let firstsPain: string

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
  await addGoalEvent(athlete, halfMarathon(), {
    id: uuidv7(),
    createdAt: new Date(),
  })
  await draftSeasonPlan(athlete, {
    id,
    startsOn: new Date().toISOString().slice(0, 10),
  })
  await approveSeasonPlan(athlete, { id })
  return id
}

onFixedWeekday()

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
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
  firstsProposal = uuidv7()
  await asFirst(async (athlete) => {
    const current = await currentSeasonPlanOf(athlete)
    // Two days ahead, so it is not yet today in any time zone.
    const ahead = new Date(Date.now() + 2 * 86_400_000).toISOString()
    const first = (current === null ? [] : keyedWorkoutsOf(current.plan)).find(
      ({ workout }) => workout.date >= ahead.slice(0, 10)
    )
    const drafted = await draftProposal(athlete, {
      id: firstsProposal,
      changes: [{ before: first?.key ?? null, after: null }],
      reasons: [],
    })
    if (drafted.status !== 'drafted') throw new Error(drafted.status)
  })
  firstsPain = uuidv7()
  await asFirst((athlete) =>
    reportPain(
      athlete,
      {
        id: firstsPain,
        area: 'knee',
        severity: 'mild',
        changesMovement: false,
      },
      { createdAt: new Date() }
    )
  )
  await asFirst((athlete) => updateForecasts(athlete))
  // A month on, so the plan's first Weeks have closed.
  await asFirst((athlete) =>
    closeWeeks(athlete, new Date(Date.now() + 30 * 86_400_000))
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

describe('Proposals and their answers', () => {
  it("are only the athlete's own, from a query that forgets to filter", async () => {
    const seen = await asSecond(async ({ tx }) => [
      ...(
        await tx.execute<{ id: string }>(sql`select id from planning.proposals`)
      ).rows,
      ...(
        await tx.execute<{ id: string }>(
          sql`select proposal_id as id from planning.proposal_answers`
        )
      ).rows,
    ])
    const firsts = await asFirst(
      async ({ tx }) =>
        (
          await tx.execute<{ id: string }>(
            sql`select id from planning.proposals`
          )
        ).rows
    )

    expect(seen).toEqual([])
    expect(firsts).toContainEqual({ id: firstsProposal })
  })

  it("cannot answer another Athlete's Proposal, even under the athlete's own ID", async () => {
    const code = await asSecond(async ({ tx, athleteId }) =>
      codeOf(
        tx.execute(
          sql`insert into planning.proposal_answers (proposal_id, athlete_id, answer) values (${firstsProposal}, ${athleteId}, 'declined')`
        )
      )
    )

    expect(code).toBe('23503')
  })
})

describe('Pain Reports', () => {
  it("are only the athlete's own, and nobody changes or deletes one", async () => {
    const seen = await asSecond(
      async ({ tx }) =>
        (
          await tx.execute<{ id: string }>(
            sql`select id from planning.pain_reports`
          )
        ).rows
    )
    const codes = []
    for (const statement of [
      sql`update planning.pain_reports set severity = 'severe'`,
      sql`delete from planning.pain_reports`,
    ])
      codes.push(await asSecond(({ tx }) => codeOf(tx.execute(statement))))
    const firsts = await asFirst(
      async ({ tx }) =>
        (
          await tx.execute<{ id: string }>(
            sql`select id from planning.pain_reports`
          )
        ).rows
    )

    expect(seen).toEqual([])
    expect(codes).toEqual(['42501', '42501'])
    expect(firsts).toEqual([{ id: firstsPain }])
  })
})

describe('Forecasts', () => {
  it('are not found for another Athlete, from a query that forgets to filter or through the planning context', async () => {
    const seen = await asSecond(async (athlete) => ({
      rows: (
        await athlete.tx.execute<{ goal_event_id: string }>(
          sql`select goal_event_id from planning.forecasts`
        )
      ).rows,
      read: await forecastsOf(athlete),
    }))
    const firsts = await asFirst(forecastsOf)

    expect(seen).toEqual({ rows: [], read: [] })
    expect(firsts).toHaveLength(1)
  })

  it("cannot change or delete another Athlete's", async () => {
    const changed = await asSecond(async ({ tx }) => [
      ...(
        await tx.execute<{ day: string }>(
          sql`update planning.forecasts set engine_version = 'changed' returning day`
        )
      ).rows,
      ...(
        await tx.execute<{ day: string }>(
          sql`delete from planning.forecasts returning day`
        )
      ).rows,
    ])

    expect(changed).toEqual([])
  })
})

describe('Kept Weeks', () => {
  it('are not found for another Athlete, from a query that forgets to filter or through the planning context', async () => {
    const seen = await asSecond(async (athlete) => ({
      rows: (
        await athlete.tx.execute<{ week_of: string }>(
          sql`select week_of from planning.kept_weeks`
        )
      ).rows,
      read: await keptWeeksOf(athlete),
    }))
    const firsts = await asFirst(keptWeeksOf)

    expect(seen).toEqual({ rows: [], read: [] })
    expect(firsts.length).toBeGreaterThan(0)
  })

  it('are never changed or deleted once judged, even by their own Athlete', async () => {
    const codes = [
      await codeOf(
        asFirst(({ tx }) =>
          tx.execute(sql`update planning.kept_weeks set kept = not kept`)
        )
      ),
      await codeOf(
        asFirst(({ tx }) => tx.execute(sql`delete from planning.kept_weeks`))
      ),
    ]

    expect(codes).toEqual(['42501', '42501'])
  })
})
