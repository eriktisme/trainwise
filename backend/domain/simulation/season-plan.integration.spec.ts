import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { workoutsPlannedBetween } from '@/domain/contexts/planning'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { dayIn } from '@/domain/platform/time-zone'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { onFixedWeekday } from '@/tests/weekdays'

import { syntheticAthlete } from './roster'
import { seedSyntheticAthletes, seedTestSeason, syntheticUsers } from './seed'

const SEED = 'spec'
// Now, so every Goal Event the roster dates from it is still ahead.
let endsOn: Date
let ownerUrl: string
let connection: Connection
let jobs: JobsConnection

onFixedWeekday()

beforeAll(async () => {
  endsOn = new Date()
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(async () => {
  await connection.close()
  await jobs.close()
})

const seed = (users: ReturnType<typeof syntheticUsers>) =>
  seedSyntheticAthletes({ worker: connection, jobs }, users, {
    seed: SEED,
    endsOn,
  })

describe("seeding the Synthetic Athletes' seasons", () => {
  const goalEventsOf = (userIds: readonly string[]) =>
    asOwner(
      ownerUrl,
      `select a.user_id, g.id, g.name, g.date::text as date
       from athletes.athletes a join planning.goal_events g on g.athlete_id = a.id
       where a.user_id = any($1) order by a.user_id, g.date, g.name`,
      [userIds]
    )

  const plansOf = (userIds: readonly string[]) =>
    asOwner(
      ownerUrl,
      // A Version keeping today, made once the furthest-east day is tomorrow in UTC, is not one more plan.
      `select a.user_id, count(v.id) filter (where v.kept_until is null)::int as versions,
              count(p.version_id)::int as approved,
              max(v.engine_input -> 'availability' ->> 'hoursPerWeek') as hours,
              bool_and(v.plan -> 'phases' @> '[{"kind": "taper"}]') as tapers
       from athletes.athletes a
       join planning.season_plan_versions v on v.athlete_id = a.id
       left join planning.season_plan_approvals p on p.version_id = v.id
       where a.user_id = any($1) group by a.user_id order by a.user_id`,
      [userIds]
    )

  const DAY_MS = 24 * 60 * 60 * 1000
  const later = (days: number) => new Date(endsOn.getTime() + days * DAY_MS)

  it('gives each Synthetic Athlete its Goal Events and an approved Season Plan built towards them, and nothing more a day later', async () => {
    const users = syntheticUsers(undefined)
    await seed(users)
    const first = await goalEventsOf(Object.values(users))
    await seedSyntheticAthletes({ worker: connection, jobs }, users, {
      seed: SEED,
      endsOn: later(1),
    })

    expect(await goalEventsOf(Object.values(users))).toEqual(first)
    expect(first.map(({ user_id, name }) => [user_id, name])).toEqual(
      Object.entries(users)
        .toSorted(([, a], [, b]) => (a < b ? -1 : 1))
        .flatMap(([key, userId]) =>
          syntheticAthlete(key as keyof typeof users).goalEvents.map(
            ({ name }) => [userId, name]
          )
        )
    )
    expect(await plansOf(Object.values(users))).toEqual(
      Object.entries(users)
        .map(([key, userId]) => ({
          user_id: userId,
          versions: 1,
          approved: 1,
          hours: String(
            syntheticAthlete(key as keyof typeof users).availability
              .hoursPerWeek
          ),
          tapers: true,
        }))
        .toSorted((a, b) => (a.user_id < b.user_id ? -1 : 1))
    )
  })

  it('gives a Synthetic Athlete a Goal Event again once it alone has passed, and leaves the rest where they are', async () => {
    const users = syntheticUsers(
      'two-event=user_one_passed_1,novice=user_one_passed_2,time-crunched=user_one_passed_3,rising=user_one_passed_4'
    )
    await seed(users)
    const before = await goalEventsOf(Object.values(users))

    // After rising's 10 km, 5 days out, and before every other Goal Event.
    await seedSyntheticAthletes({ worker: connection, jobs }, users, {
      seed: SEED,
      endsOn: later(10),
    })

    const after = await goalEventsOf(Object.values(users))
    const fresh = after.filter(({ id }) => !before.some((old) => old.id === id))
    expect(after).toEqual(expect.arrayContaining(before))
    expect(fresh).toEqual([
      {
        user_id: 'user_one_passed_4',
        id: expect.any(String),
        name: 'Club 10 km',
        // Dated from today in Sydney, where rising lives.
        date: dayIn(later(15), syntheticAthlete('rising').timeZone),
      },
    ])
    const [rising] = await plansOf(['user_one_passed_4'])
    expect(rising).toMatchObject({ versions: 2, approved: 2 })
  })

  it('gives a Synthetic Athlete whose Goal Events have all passed new ones, and a Season Plan built towards them', async () => {
    const users = syntheticUsers(
      'two-event=user_passed_1,novice=user_passed_2,time-crunched=user_passed_3,rising=user_passed_4'
    )
    await seed(users)
    const passed = await goalEventsOf(Object.values(users))

    // After the furthest Goal Event of the roster, 223 days out.
    await seedSyntheticAthletes({ worker: connection, jobs }, users, {
      seed: SEED,
      endsOn: later(230),
    })

    const now = await goalEventsOf(Object.values(users))
    const fresh = now.filter(({ id }) => !passed.some((old) => old.id === id))
    expect(now.length).toBe(passed.length * 2)
    const names = (rows: typeof now) =>
      rows.map(({ name }) => String(name)).toSorted((a, b) => (a < b ? -1 : 1))
    expect(names(fresh)).toEqual(names(passed))
    for (const { date } of fresh)
      expect(date >= later(230).toISOString().slice(0, 10)).toBe(true)
    for (const plan of await plansOf(Object.values(users)))
      expect(plan).toMatchObject({ versions: 2, approved: 2, tapers: true })
  })

  it("plans from the Synthetic Athlete's own today, where it is already a day ahead of UTC, with Weeks of the plan behind it", async () => {
    const users = syntheticUsers(
      'two-event=user_own_today_1,novice=user_own_today_2,time-crunched=user_own_today_3,rising=user_own_today'
    )
    // Monday 08:00 in Sydney, still Sunday in UTC, so the two days fall in different Weeks.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-07-05T22:00:00Z'))
    try {
      await seedSyntheticAthletes({ worker: connection, jobs }, users, {
        seed: SEED,
        endsOn: new Date(),
      })
    } finally {
      vi.useRealTimers()
    }

    const planned = await asOwner(
      ownerUrl,
      `select v.engine_input ->> 'startsOn' as starts_on, g.date::text as race
       from athletes.athletes a
       join planning.season_plan_versions v on v.athlete_id = a.id
       join planning.goal_events g on g.athlete_id = a.id and g.name = 'Club 10 km'
       where a.user_id = 'user_own_today'`
    )
    // Its first plan starts four Weeks before the Week of its own today, so Weeks of it are behind it to judge.
    expect(planned).toEqual([{ starts_on: '2026-06-08', race: '2026-07-11' }])
  })

  it('judges each Goal Event of a fresh season from Weeks of its plan mostly done, so the app shows its Strong Point and Limiter from the start', async () => {
    const users = syntheticUsers(undefined)
    await seed(users)

    const latest = await asOwner(
      ownerUrl,
      `select distinct on (f.goal_event_id) f.forecast -> 'judgement' as judgement,
         (select factor -> 'params' from jsonb_array_elements(f.forecast -> 'factors') factor
          where factor ->> 'code' = 'plan-followed') as followed
       from planning.forecasts f join athletes.athletes a on a.id = f.athlete_id
       where a.user_id = any($1) order by f.goal_event_id, f.day desc, f.week_of desc`,
      [Object.values(users)]
    )
    expect(latest.map(({ judgement }) => judgement.kind)).toContain('judged')
    for (const { judgement, followed } of latest) {
      // One the plan gives no session long enough to measure its drift waits for one, as it would for any Athlete.
      if (judgement.kind === 'waiting')
        expect(judgement.params.weeks).toBeGreaterThanOrEqual(
          judgement.params.weeksNeeded
        )
      expect(followed.done / followed.due).toBeGreaterThan(0.6)
    }
  })

  it('gives a test season a Workout today on the one day its roster week rests, so an end-to-end flow never depends on the weekday', async () => {
    const monday = '2026-12-21'
    const today = await connection.asUser('user_test_season', async (user) => {
      const added = await addSyntheticAthlete(user)
      if (added.outcome === 'real athlete') throw new Error(added.outcome)
      await seedTestSeason(added.bound, monday, 'Europe/Amsterdam')
      return workoutsPlannedBetween(added.bound, monday, monday)
    })

    expect(today.flatMap(({ workouts }) => workouts)).not.toEqual([])
  })
})
