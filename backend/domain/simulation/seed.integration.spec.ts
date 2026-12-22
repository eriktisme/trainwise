import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Client, type QueryResultRow } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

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

import { syntheticAthlete } from './roster'
import { seasonFor, seedSyntheticAthletes, syntheticUsers } from './seed'
import { simulateSeason } from './season'

const SEED = 'spec'
// Now, so every Goal Event the roster dates from it is still ahead.
const ENDS_ON = new Date()
const TWO_EVENT = syntheticAthlete('two-event')
// Before the Monday four Weeks before this one, where a first plan starts, so up to here a season is the simulated one.
const BEFORE_PLAN = new Date(ENDS_ON.getTime() - 35 * 24 * 60 * 60 * 1000)
const idsBeforePlan = (
  activities: readonly { id: string; startedAt: Date }[]
) =>
  activities
    .filter(({ startedAt }) => startedAt < BEFORE_PLAN)
    .map(({ id }) => id)

let environment: TestEnvironment
let ownerUrl: string
let connection: Connection
let jobs: JobsConnection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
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
    const seeded = (await read()).activities.map(({ id }) => id)
    const second = await seed()

    const { athlete, activities, wellness } = await read()
    expect(first['two-event']).toBe('added')
    expect(second['two-event']).toBe('already synthetic')
    expect(athlete.synthetic).toBe(true)
    expect(idsBeforePlan(activities)).toEqual(idsBeforePlan(season.activities))
    expect(activities.map(({ id }) => id)).toEqual(seeded)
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

  it('gives a test account named after the defaults were seeded a full season of its own', async () => {
    await seed(syntheticUsers(undefined))

    await seed(syntheticUsers('time-crunched=user_named_later'))

    const activities = await connection.asUser(
      'user_named_later',
      async (user) => activitiesOf(await signIn(user))
    )
    expect(idsBeforePlan(activities)).toEqual(
      idsBeforePlan(
        seasonFor(syntheticAthlete('time-crunched'), 'user_named_later', {
          seed: SEED,
          endsOn: ENDS_ON,
        }).activities
      )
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
