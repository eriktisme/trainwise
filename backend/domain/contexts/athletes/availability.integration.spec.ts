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
  removeInterruption,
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
    without: ['api', 'jobs', 'intervals', 'console'],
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
  easeBack: false,
  stillPossible: [],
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

describe('removing time off', () => {
  it('deletes the Interruption, and a second removal finds nothing', async () => {
    const added = injury()

    const answers = await as('user_removes', async (athlete) => {
      await addInterruption(athlete, added)
      return [
        await removeInterruption(athlete, { id: added.id }),
        await removeInterruption(athlete, { id: added.id }),
      ]
    })
    const left = await as('user_removes', interruptionsOf)

    expect(answers).toEqual([
      { outcome: 'accepted' },
      { outcome: 'refused', reason: 'not found' },
    ])
    expect(left).toEqual([])
  })
})

// Drizzle wraps the driver's error, which carries the SQLSTATE.
const postgresCode = (error: unknown): unknown =>
  Reflect.get(
    Reflect.get(error as object, 'cause') ?? (error as object),
    'code'
  )

describe('a busy period', () => {
  const busy = (): Interruption => ({
    id: uuidv7(),
    type: 'busy',
    startsOn: '2026-05-04',
    endsOn: '2026-05-15',
    restriction: null,
    easeBack: true,
    stillPossible: [],
  })

  it('is stored with whether training eases back in afterwards', async () => {
    const added = busy()

    const stored = await as('user_busy', async (athlete) => {
      await addInterruption(athlete, added)
      return interruptionsOf(athlete)
    })

    expect(stored).toEqual([added])
  })

  // The domain refuses these first; the checks hold even for a write that skips it.
  it.each([
    ['until cleared', { ends_on: null }],
    ['with a restriction', { restriction: 'easy-only' }],
  ])('is refused by Postgres %s', async (_, columns) => {
    const row = { ...busy(), ...columns }
    const code = await connection
      .asUser('user_busy_refused', async (scope) => {
        await signIn(scope)
        await scope.tx.execute(
          sql`insert into athletes.interruptions (id, athlete_id, type, starts_on, ends_on, restriction)
              values (${row.id}, athletes.current_athlete_id(), 'busy', ${row.startsOn},
                ${'ends_on' in row ? row.ends_on : row.endsOn}, ${row.restriction})`
        )
      })
      .then(() => 'stored', postgresCode)

    expect(code).toBe('23514')
  })

  it('is the only kind Postgres lets ease back in', async () => {
    const code = await connection
      .asUser('user_holiday_eased', async (scope) => {
        await signIn(scope)
        await scope.tx.execute(
          sql`insert into athletes.interruptions (id, athlete_id, type, starts_on, ends_on, ease_back)
              values (${uuidv7()}, athletes.current_athlete_id(), 'holiday', '2026-05-04', '2026-05-15', true)`
        )
      })
      .then(() => 'stored', postgresCode)

    expect(code).toBe('23514')
  })
})

describe('gear time off', () => {
  it('is stored with the Sports Still Possible', async () => {
    const added: Interruption = {
      id: uuidv7(),
      type: 'gear',
      startsOn: '2026-12-19',
      endsOn: '2026-12-27',
      restriction: null,
      easeBack: false,
      stillPossible: ['running'],
    }

    const stored = await as('user_gear', async (athlete) => {
      await addInterruption(athlete, added)
      return interruptionsOf(athlete)
    })

    expect(stored).toEqual([added])
  })

  // The domain refuses this first; the check holds even for a write that skips it.
  it('keeps Sports Still Possible off an illness in Postgres', async () => {
    const code = await connection
      .asUser('user_ill_still_possible', async (scope) => {
        await signIn(scope)
        await scope.tx.execute(
          sql`insert into athletes.interruptions (id, athlete_id, type, starts_on, ends_on, still_possible)
              values (${uuidv7()}, athletes.current_athlete_id(), 'illness', '2026-05-04', '2026-05-15', array['running'])`
        )
      })
      .then(() => 'stored', postgresCode)

    expect(code).toBe('23514')
  })
})

describe('another athlete', () => {
  it("cannot see, change, end, remove or take the first athlete's Interruption", async () => {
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
      remove: await removeInterruption(athlete, { id: theirs.id }),
      // With no WHERE or RETURNING, only the delete policy stands between this and every row.
      deleted: await athlete.tx
        .execute(sql`delete from athletes.interruptions`)
        .then(() => 'ran'),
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
      remove: { outcome: 'refused', reason: 'not found' },
      deleted: 'ran',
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
