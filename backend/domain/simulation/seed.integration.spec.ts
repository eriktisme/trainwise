import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Client, type QueryResultRow } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  currentAthlete,
  signIn,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import {
  activitiesOf,
  activitiesOnDaysBetween,
  recordActivities,
} from '@/domain/contexts/training'
import { wellnessOf } from '@/domain/contexts/wellness'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { dayIn } from '@/domain/platform/time-zone'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { syntheticAthlete } from './roster'
import { seasonFor, seedSyntheticAthletes, syntheticUsers } from './seed'
import { simulateSeason } from './season'

const SEED = 'spec'
// Now, so every Goal Event the roster dates from it is still ahead.
const ENDS_ON = new Date()
const TWO_EVENT = syntheticAthlete('two-event')

let environment: TestEnvironment
let ownerUrl: string
let connection: Connection
let jobs: JobsConnection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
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

const seed = (users = syntheticUsers('two-event=user_test_account')) =>
  seedSyntheticAthletes({ worker: connection, jobs }, users, {
    seed: SEED,
    endsOn: ENDS_ON,
  })

describe('seeding the Synthetic Athletes', () => {
  it('gives a test account a Synthetic Athlete with a full season of Activities and wellness, and changes nothing the second time', async () => {
    const season = seasonFor(TWO_EVENT, 'user_test_account', {
      seed: SEED,
      endsOn: ENDS_ON,
    })
    const read = () =>
      connection.asUser('user_test_account', async (user) => {
        const scope = await signIn(user)
        return {
          athlete: await currentAthlete(scope),
          activities: await activitiesOf(scope),
          wellness: await wellnessOf(scope, {
            from: season.wellness[0]?.day ?? '',
            to: season.wellness.at(-1)?.day ?? '',
          }),
        }
      })

    const first = await seed()
    const second = await seed()

    const { athlete, activities, wellness } = await read()
    expect(first['two-event']).toBe('added')
    expect(second['two-event']).toBe('already synthetic')
    expect(athlete.synthetic).toBe(true)
    expect(activities.map((activity) => activity.id)).toEqual(
      season.activities.map((activity) => activity.id)
    )
    expect(
      wellness.map(({ day, values }) => ({
        day,
        measures: Object.fromEntries(
          values.map(({ measure, value }) => [measure, value])
        ),
      }))
    ).toEqual(season.wellness)
    expect(
      new Set(wellness.flatMap(({ values }) => values.map((v) => v.provider)))
    ).toEqual(new Set(['synthetic']))
  })

  it('adds the mornings since on a later start, the ones a season seeded then would hold, and leaves the ones before as they were', async () => {
    // Users of its own, since a seeding at an earlier end than one before it is refused.
    const users = syntheticUsers(
      'two-event=user_later_1,novice=user_later_2,time-crunched=user_later_3,rising=user_wellness_later'
    )
    const wellness = () =>
      connection.asUser('user_wellness_later', async (user) =>
        (
          await wellnessOf(await signIn(user), {
            from: '1970-01-01',
            to: '2999-12-31',
          })
        ).map(({ day, values }) => ({
          day,
          measures: Object.fromEntries(
            values.map(({ measure, value }) => [measure, value])
          ),
        }))
      )
    // A Tuesday evening and the Thursday afternoon after in Sydney, so both seasons have the same weeks and sessions.
    const [earlier, later] = [
      new Date('2026-07-07T10:00:00Z'),
      new Date('2026-07-09T05:00:00Z'),
    ]
    await seedSyntheticAthletes({ worker: connection, jobs }, users, {
      seed: SEED,
      endsOn: earlier,
    })
    const before = await wellness()

    await seedSyntheticAthletes({ worker: connection, jobs }, users, {
      seed: SEED,
      endsOn: later,
    })

    const after = await wellness()
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after.length).toBe(before.length + 2)
    expect(after).toEqual(
      seasonFor(syntheticAthlete('rising'), 'user_wellness_later', {
        seed: SEED,
        endsOn: later,
      }).wellness
    )
  })

  it('dates each Activity by its own day where the Synthetic Athlete lives, as matching and a plan read it', async () => {
    const rising = syntheticAthlete('rising')
    await seed(syntheticUsers('rising=user_own_day'))

    const read = await connection.asUser('user_own_day', async (user) =>
      activitiesOnDaysBetween(await signIn(user), '1970-01-01', '2999-12-31')
    )

    // Its morning sessions start before 10:00 in Sydney, still the day before in UTC.
    expect(
      read.filter(
        ({ startedAt }) =>
          dayIn(startedAt, rising.timeZone) !== dayIn(startedAt, 'UTC')
      )
    ).not.toEqual([])
    expect(read.map(({ on }) => on)).toEqual(
      read.map(({ startedAt }) => dayIn(startedAt, rising.timeZone))
    )
  })

  it('gives each Synthetic Athlete Thresholds and Zones for running and cycling', async () => {
    const users = syntheticUsers(undefined)
    await seed(users)

    for (const userId of Object.values(users)) {
      const thresholds = await connection.asUser(userId, async (user) =>
        thresholdsOf(await signIn(user))
      )
      expect(thresholds?.restingHeartRate).toBeGreaterThan(0)
      expect(
        thresholds?.sports.map((sport) => ({
          sport: sport.sport,
          threshold: sport.thresholdPace ?? sport.thresholdPower,
          heartRate: sport.thresholdHeartRate,
          zones: (sport.sport === 'running'
            ? sport.paceZones
            : sport.powerZones
          ).length,
          heartRateZones: sport.heartRateZones.length,
        }))
      ).toEqual([
        {
          sport: 'running',
          threshold: expect.any(Number),
          heartRate: expect.any(Number),
          zones: 7,
          heartRateZones: 7,
        },
        {
          sport: 'cycling',
          threshold: expect.any(Number),
          heartRate: expect.any(Number),
          zones: 7,
          heartRateZones: 7,
        },
      ])
    }
  })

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
  const later = (days: number) => new Date(ENDS_ON.getTime() + days * DAY_MS)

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

  it('judges each Goal Event of a fresh season, so the app shows its Strong Point and Limiter from the start', async () => {
    const users = syntheticUsers(undefined)
    await seed(users)

    const judged = await asOwner(
      ownerUrl,
      `select distinct on (f.goal_event_id) f.forecast -> 'judgement' ->> 'kind' as kind
       from planning.forecasts f join athletes.athletes a on a.id = f.athlete_id
       where a.user_id = any($1) order by f.goal_event_id, f.day desc, f.week_of desc`,
      [Object.values(users)]
    )
    expect(judged.length).toBeGreaterThan(0)
    expect(judged.every(({ kind }) => kind === 'judged')).toBe(true)
  })

  it('gives a test account named after the defaults were seeded a full season of its own', async () => {
    await seed(syntheticUsers(undefined))

    await seed(syntheticUsers('time-crunched=user_named_later'))

    const activities = await connection.asUser(
      'user_named_later',
      async (user) => activitiesOf(await signIn(user))
    )
    expect(activities.map((activity) => activity.id)).toEqual(
      seasonFor(syntheticAthlete('time-crunched'), 'user_named_later', {
        seed: SEED,
        endsOn: ENDS_ON,
      }).activities.map((activity) => activity.id)
    )
  })

  it('leaves a User who already has a real Athlete real, and adds nothing to their training', async () => {
    await connection.asUser('user_real_person', async (user) => {
      await signIn(user)
    })

    const outcomes = await seed(syntheticUsers('novice=user_real_person'))

    const { athlete, activities } = await connection.asUser(
      'user_real_person',
      async (user) => {
        const scope = await signIn(user)
        return {
          athlete: await currentAthlete(scope),
          activities: await activitiesOf(scope),
        }
      }
    )
    expect(outcomes.novice).toBe('real athlete')
    expect(athlete.synthetic).toBe(false)
    expect(activities).toEqual([])
  })
})

describe('a query across athletes', () => {
  /* Runs as trainwise_jobs, the role every query across athletes holds. */
  const acrossAthletes = async (query: string): Promise<QueryResultRow[]> => {
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    try {
      await client.query('begin')
      await client.query('set local role trainwise_jobs')
      const { rows } = await client.query(query)
      await client.query('commit')
      return rows
    } finally {
      await client.end()
    }
  }

  it('sees every real Athlete and their Activities, and no Synthetic Athlete', async () => {
    await seed()
    const real = await connection.asUser(
      'user_racing_for_real',
      async (user) => {
        const athlete = await signIn(user)
        await recordActivities(
          athlete,
          simulateSeason(TWO_EVENT, {
            seed: 'real',
            // A whole week, since a week ending now holds none on a Monday morning.
            endsOn: new Date('2026-12-13T23:00:00Z'),
            weeks: 1,
          }).activities
        )
        return athlete.athleteId
      }
    )

    const athletes = await acrossAthletes('select id from athletes.athletes')
    const activities = await acrossAthletes(
      'select distinct athlete_id as id from training.activities'
    )

    expect(athletes).toContainEqual({ id: real })
    expect(activities).toEqual([{ id: real }])
    const synthetic = await acrossAthletes(
      'select count(*)::int as count from athletes.athletes where synthetic'
    )
    expect(synthetic).toEqual([{ count: 0 }])
  })
})
