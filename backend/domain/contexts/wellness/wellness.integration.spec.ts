import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  type ProviderWellnessDay,
  recordWellnessFrom,
  wellnessOf,
} from '@/domain/contexts/wellness'
import { type Connection, connect } from '@/domain/db/connection'
import type { AthleteScope } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

const INSUFFICIENT_PRIVILEGE = '42501'
const SOURCE = { provider: 'intervals', account: 'i100001' }
const WEEK = { from: '2027-01-01', to: '2027-01-31' }

let connection: Connection

const as = <T>(userId: string, work: (athlete: AthleteScope) => Promise<T>) =>
  connection.asUser(userId, async (user) => work(await signIn(user)))

// Each write a second after the last, as fetches sent one after another are.
let clock = Date.parse('2027-01-13T07:00:00Z')
const fetched = (oldest: string, newest: string, at = (clock += 1000)) => ({
  window: { oldest, newest },
  at: new Date(at),
})

const stored = async (user: string) =>
  (await as(user, (athlete) => wellnessOf(athlete, WEEK))).map(
    ({ day, values }) =>
      `${day}: ${values.map((v) => `${v.measure} ${v.value}`).join(', ')}`
  )

const night = (day: string, restingHR = 47): ProviderWellnessDay => ({
  day,
  measures: {
    'sleep duration': 26_100,
    'resting heart rate': restingHR,
    'hrv rmssd': 61.5,
  },
})

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
})

afterAll(async () => {
  await connection.close()
})

describe("an Athlete's Wellness", () => {
  it('changes nothing when the same days come again, and follows what the Provider corrected or removed', async () => {
    const user = 'user_wellness_repeats'
    const first = [night('2027-01-11'), night('2027-01-12')]
    await as(user, (athlete) =>
      recordWellnessFrom(
        athlete,
        SOURCE,
        fetched('2027-01-11', '2027-01-12'),
        first
      )
    )

    const repeated = await as(user, (athlete) =>
      recordWellnessFrom(
        athlete,
        SOURCE,
        fetched('2027-01-11', '2027-01-12'),
        first
      )
    )
    const corrected = await as(user, (athlete) =>
      recordWellnessFrom(athlete, SOURCE, fetched('2027-01-11', '2027-01-12'), [
        night('2027-01-11', 4),
        { day: '2027-01-12', measures: { 'sleep duration': 26_100 } },
      ])
    )
    const [eleventh, twelfth] = await as(user, (athlete) =>
      wellnessOf(athlete, WEEK)
    )

    expect(repeated).toEqual({ outcome: 'stored', changed: 0 })
    expect(corrected).toEqual({ outcome: 'stored', changed: 3 })
    // Kept as sent, but marked, since no resting heart rate is 4.
    expect(eleventh?.values).toContainEqual({
      measure: 'resting heart rate',
      value: 4,
      unit: 'beats per minute',
      plausible: false,
      provider: 'intervals',
    })
    expect(twelfth?.values.map((value) => value.measure)).toEqual([
      'sleep duration',
    ])
  })

  it('never touches a day outside the window the Provider answered for', async () => {
    const user = 'user_wellness_window'
    await as(user, (athlete) =>
      recordWellnessFrom(athlete, SOURCE, fetched('2027-01-10', '2027-01-14'), [
        night('2027-01-10'),
        night('2027-01-12'),
        night('2027-01-14'),
      ])
    )

    // Intervals.icu answers nothing for the 12th now; the days either side were not asked about.
    await as(user, (athlete) =>
      recordWellnessFrom(
        athlete,
        SOURCE,
        fetched('2027-01-11', '2027-01-13'),
        []
      )
    )

    expect(await stored(user)).toEqual([
      '2027-01-10: sleep duration 26100, resting heart rate 47, hrv rmssd 61.5',
      '2027-01-14: sleep duration 26100, resting heart rate 47, hrv rmssd 61.5',
    ])
  })

  it('never lets a fetch sent earlier overwrite or remove what a later one stored', async () => {
    const user = 'user_wellness_late'
    const sent = clock
    await as(user, (athlete) =>
      recordWellnessFrom(athlete, SOURCE, fetched('2027-01-12', '2027-01-12'), [
        night('2027-01-12', 52),
      ])
    )

    const late = await as(user, (athlete) =>
      recordWellnessFrom(
        athlete,
        SOURCE,
        fetched('2027-01-12', '2027-01-12', sent - 60_000),
        []
      )
    )

    expect(late).toEqual({ outcome: 'stale' })
    expect(await stored(user)).toEqual([
      '2027-01-12: sleep duration 26100, resting heart rate 52, hrv rmssd 61.5',
    ])
  })

  it("is only the Athlete's own: another reads none of it, and cannot change, remove or add to it", async () => {
    await as('user_wellness_first', (athlete) =>
      recordWellnessFrom(athlete, SOURCE, fetched('2027-01-12', '2027-01-12'), [
        night('2027-01-12'),
      ])
    )
    const firstId = await as('user_wellness_first', async (a) => a.athleteId)

    const seen = await as('user_wellness_second', async (athlete) => ({
      read: await wellnessOf(athlete, WEEK),
      // None of these filters by athlete: they are the buggy ones row-level security exists for.
      unfiltered: await athlete.tx.execute<{ day: string }>(
        sql`select day from wellness.measures`
      ),
      changed: await athlete.tx.execute<{ one: number }>(
        sql`update wellness.measures set value = 99 returning 1 as one`
      ),
      removed: await athlete.tx.execute<{ one: number }>(
        sql`delete from wellness.measures returning 1 as one`
      ),
    }))
    const added = as('user_wellness_second', (athlete) =>
      athlete.tx.execute(
        sql`insert into wellness.measures (athlete_id, provider, account, day, measure, value, unit, plausible)
            values (${firstId}, 'intervals', 'i1', '2027-01-13', 'resting heart rate', 99, 'beats per minute', false)`
      )
    )

    expect(seen.read).toEqual([])
    expect(seen.unfiltered.rows).toEqual([])
    expect(seen.changed.rows).toEqual([])
    expect(seen.removed.rows).toEqual([])
    await expect(added).rejects.toMatchObject({
      cause: { code: INSUFFICIENT_PRIVILEGE },
    })
    const [kept] = await as('user_wellness_first', (athlete) =>
      wellnessOf(athlete, WEEK)
    )
    expect(
      kept?.values.find((v) => v.measure === 'resting heart rate')
    ).toMatchObject({ value: 47 })
  })
})
