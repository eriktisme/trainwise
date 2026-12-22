import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  activityChangesAfter,
  type ProviderActivity,
  recordActivitiesFrom,
  removeActivitiesFrom,
  type StoredPosition,
  updatePositionOf,
} from '@/domain/contexts/training'
import {
  type AthleteScope,
  connect,
  type Connection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { waitForRows } from '@/tests/jobs'

const PROVIDER = { provider: 'intervals.icu', account: 'i100001' }

let environment: TestEnvironment
let ownerUrl: string
let first: Connection
let second: Connection
let reader: Connection

const run = (
  providerActivityId: string,
  name = 'Easy run'
): ProviderActivity => ({
  providerActivityId,
  sport: 'running',
  name,
  startedAt: new Date('2027-01-12T18:00:00Z'),
  durationSeconds: 2700,
  distanceMeters: 8100,
  averageHeartRate: 142,
  averagePower: null,
  trainingLoad: 41,
})

// Every page from `after` on, as a phone's Update reads them.
const readAfter = async (user: string, after: StoredPosition | null) =>
  reader.asUser(user, async (scope) =>
    activityChangesAfter(await signIn(scope), after, 1000)
  )

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  first = await connect(database.workerUrl)
  second = await connect(database.workerUrl)
  reader = await connect(database.workerUrl)
})

afterAll(async () => {
  await Promise.all([first.close(), second.close(), reader.close()])
})

describe("an Athlete's Update", () => {
  it('never loses an Activity when two writers overlap', async () => {
    const user = 'user_overlapping'
    // Already has training, so both writers find the Athlete's counter there.
    await reader.asUser(user, async (scope) =>
      recordActivitiesFrom(await signIn(scope), PROVIDER, [run('i0')])
    )
    const secondPid = await second.asUser(user, async ({ tx }) => {
      const answer = await tx.execute<{ pid: number }>(
        sql`select pg_backend_pid() as pid`
      )
      return answer.rows[0]?.pid
    })
    let commitFirst = () => {}
    const firstHolds = new Promise<void>((resolve) => {
      commitFirst = resolve
    })
    let firstStored = () => {}
    const storedByFirst = new Promise<void>((resolve) => {
      firstStored = resolve
    })
    // Stored, then held open, as the Import holds a page's transaction.
    const firstWriter = first.asUser(user, async (scope) => {
      await recordActivitiesFrom(await signIn(scope), PROVIDER, [run('i1')])
      firstStored()
      await firstHolds
    })
    await storedByFirst
    const secondWriter = second.asUser(user, async (scope) =>
      recordActivitiesFrom(await signIn(scope), PROVIDER, [run('i2')])
    )
    // A positive signal: the second writer has either committed or is waiting on the first.
    await Promise.race([
      secondWriter,
      waitForRows(
        ownerUrl,
        `select 1 from pg_stat_activity where pid = ${Number(secondPid)} and wait_event_type = 'Lock'`,
        (rows) => rows.length > 0
      ),
    ])
    const between = await readAfter(user, null)
    commitFirst()
    await Promise.all([firstWriter, secondWriter])
    const after = await readAfter(user, between.position)

    const seen = [...between.changed, ...after.changed].map(
      (activity) => activity.name
    )
    expect(seen).toHaveLength(3)
  })

  it('sends a change and a removal after what the phone already has, and nothing for an Activity fetched again unchanged', async () => {
    const user = 'user_changing'
    const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
      first.asUser(user, async (scope) => work(await signIn(scope)))
    await asAthlete((athlete) =>
      recordActivitiesFrom(athlete, PROVIDER, [run('i1'), run('i2')])
    )
    const held = await readAfter(user, null)
    const [renamed, removed] = held.changed

    await asAthlete((athlete) =>
      recordActivitiesFrom(athlete, PROVIDER, [
        run('i1', 'Hill reps'),
        run('i2'),
      ])
    )
    await asAthlete((athlete) =>
      removeActivitiesFrom(athlete, PROVIDER.provider, ['i2'])
    )
    const next = await readAfter(user, held.position)

    expect(next.changed.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: renamed?.id, name: 'Hill reps' },
    ])
    expect(next.removed).toEqual([removed?.id])
  })

  it('never brings back an Activity removed after a fetch of it began', async () => {
    const user = 'user_removed_meanwhile'
    const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
      first.asUser(user, async (scope) => work(await signIn(scope)))
    await asAthlete((athlete) =>
      recordActivitiesFrom(athlete, PROVIDER, [run('i1')])
    )
    const fetchBegan = await asAthlete(updatePositionOf)
    await asAthlete((athlete) =>
      removeActivitiesFrom(athlete, PROVIDER.provider, ['i1'])
    )

    const late = await asAthlete((athlete) =>
      recordActivitiesFrom(athlete, PROVIDER, [run('i1')], {
        notRemovedAfter: fetchBegan,
      })
    )
    const fetchedSince = await asAthlete((athlete) =>
      recordActivitiesFrom(athlete, PROVIDER, [run('i1')], {
        notRemovedAfter: fetchBegan + 1000,
      })
    )

    expect([late, fetchedSince]).toEqual([0, 1])
  })
})
