import { startTestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { Client } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addInterruption,
  type Availability,
  availabilityOf,
  changeInterruption,
  endInterruption,
  type Interruption,
  interruptionsOf,
  setAvailability,
  signIn,
} from '@/domain/contexts/athletes'
import type { AthleteScope } from '@/domain/db/connection'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

let ownerUrl: string
let connection: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.workerUrl)
})

afterAll(async () => {
  await connection.close()
})

const as = <T>(
  user: string,
  work: (athlete: AthleteScope) => Promise<T>
): Promise<T> =>
  connection.asUser(user, async (scope) => work(await signIn(scope)))

const availability: Availability = {
  hoursPerWeek: 7.5,
  preferredDays: [
    { day: 'tuesday', times: ['evening'] },
    { day: 'saturday', times: ['morning'] },
  ],
  doubleDays: ['saturday'],
  gymAccess: true,
}

const injury = (): Interruption => ({
  id: uuidv7(),
  type: 'injury',
  startsOn: '2026-03-02',
  endsOn: null,
  restriction: 'easy-cycling-only',
})

describe('Availability and Interruptions in Postgres', () => {
  it('sets Availability, and adds, changes and ends an Interruption', async () => {
    const added = injury()

    const stored = await as('user_sets', async (athlete) => {
      await setAvailability(athlete, availability)
      await setAvailability(athlete, { ...availability, hoursPerWeek: 5 })
      await addInterruption(athlete, added)
      await changeInterruption(athlete, {
        ...added,
        restriction: 'no-training',
      })
      await endInterruption(athlete, { id: added.id, endsOn: '2026-04-10' })
      return {
        availability: await availabilityOf(athlete),
        interruptions: await interruptionsOf(athlete),
      }
    })

    expect(stored).toEqual({
      availability: { ...availability, hoursPerWeek: 5 },
      interruptions: [
        { ...added, restriction: 'no-training', endsOn: '2026-04-10' },
      ],
    })
  })

  it('changes nothing when every command arrives a second time', async () => {
    const added = injury()
    const commands = async (athlete: AthleteScope) => [
      await setAvailability(athlete, availability),
      await addInterruption(athlete, added),
      await endInterruption(athlete, { id: added.id, endsOn: '2026-03-20' }),
    ]

    // xmin is the transaction that last wrote a row, so a rewrite with equal values still moves it.
    const versions = async (athlete: AthleteScope) =>
      (
        await athlete.tx.execute<{ xmin: string }>(
          sql`select xmin::text from athletes.availabilities union all select xmin::text from athletes.interruptions`
        )
      ).rows
    const sent = (athlete: AthleteScope) =>
      commands(athlete).then(async (answers) => ({
        answers,
        interruptions: await interruptionsOf(athlete),
      }))

    const first = await as('user_repeats', sent)
    const before = await as('user_repeats', versions)
    const again = await as('user_repeats', sent)
    const after = await as('user_repeats', versions)

    expect(again).toEqual(first)
    expect(again.answers).toEqual(Array(3).fill({ outcome: 'accepted' }))
    expect(again.interruptions).toEqual([{ ...added, endsOn: '2026-03-20' }])
    expect(after).toEqual(before)
  })
})

describe('another athlete', () => {
  it("cannot see, change, end or take the first athlete's Interruption", async () => {
    const theirs = injury()
    await as('user_owner', async (athlete) => {
      await setAvailability(athlete, availability)
      await addInterruption(athlete, theirs)
    })

    const answers = await as('user_intruder', async (athlete) => ({
      change: await changeInterruption(athlete, {
        ...theirs,
        endsOn: '2026-03-03',
      }),
      end: await endInterruption(athlete, {
        id: theirs.id,
        endsOn: '2026-03-03',
      }),
      add: await addInterruption(athlete, { ...theirs, restriction: null }),
      // Forgets to filter by athlete, as a buggy query would.
      seen: (
        await athlete.tx.execute<{ id: string }>(
          sql`select id from athletes.interruptions union all select athlete_id from athletes.availabilities`
        )
      ).rows,
    }))
    const kept = await as('user_owner', interruptionsOf)

    expect(answers).toEqual({
      change: { outcome: 'refused', reason: 'not found' },
      end: { outcome: 'refused', reason: 'not found' },
      add: { outcome: 'refused', reason: 'already exists' },
      seen: [],
    })
    expect(kept).toEqual([theirs])
  })
})

describe('a query across athletes', () => {
  it('cannot read Availability or Interruptions', async () => {
    const client = new Client({ connectionString: ownerUrl })
    await client.connect()
    const codes: unknown[] = []
    try {
      for (const table of ['interruptions', 'availabilities']) {
        await client.query('begin')
        await client.query('set local role trainwise_jobs')
        codes.push(
          await client.query(`select 1 from athletes.${table}`).then(
            () => 'read',
            (error: unknown) => Reflect.get(error as object, 'code')
          )
        )
        await client.query('rollback')
      }
    } finally {
      await client.end()
    }

    expect(codes).toEqual(['42501', '42501'])
  })
})
