import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
let athletes: ReturnType<typeof importing>

// Three pages of 500, so the Import is seen part-way.
const HISTORY = 1037

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: HISTORY })
})

const storedFor = (athleteId: string) =>
  asOwner(
    ownerUrl,
    `select count(*)::int as count, count(distinct provider_activity_id)::int as distinct
     from training.activities where athlete_id = $1 and provider = 'intervals.icu'`,
    [athleteId]
  )

describe('importing history from Intervals.icu', () => {
  it('shows how far it got while it runs, then that it is done, through the Update', async () => {
    await athletes.fake('/_fake/activities/hold', { after: 1 })

    const connection = await athletes.connectAs('user_importing')
    await athletes.pageHeld()
    const partWay = await athletes.updateOf('user_importing')
    await athletes.fake('/_fake/activities/release', {})
    await athletes.importEnded(connection)
    const finished = await athletes.updateOf('user_importing')

    expect(partWay.import).toMatchObject({
      status: 'running',
      activities: 500,
      startedAt: connection.connectedAt.toISOString(),
      finishedAt: null,
    })
    expect(partWay.activities.changed).toHaveLength(100)
    expect(finished.import).toMatchObject({
      status: 'done',
      activities: HISTORY,
    })
  })

  it('ends with one copy of each Activity when connecting again imports the same history again', async () => {
    const first = await athletes.connectAs('user_twice')
    await athletes.importEnded(first)
    const again = await athletes.connectAs('user_twice')
    await athletes.importEnded(again)

    const [stored] = await storedFor(again.athleteId)
    const { import: progress } = await athletes.updateOf('user_twice')
    expect(again.connectedAt.getTime()).toBeGreaterThan(
      first.connectedAt.getTime()
    )
    expect(stored).toEqual({ count: HISTORY, distinct: HISTORY })
    expect(progress).toMatchObject({ status: 'done', activities: HISTORY })
  })

  it('starts nothing for a Synthetic Athlete who connects: no message, no Import', async () => {
    const api = await connect(workerUrl)
    await api
      .asUser('user_synthetic', (user) => addSyntheticAthlete(user))
      .finally(() => api.close())

    const { athleteId } = await athletes.connectAs('user_synthetic')

    const recorded = await asOwner(
      ownerUrl,
      `select type from outbox.messages where athlete_id = $1`,
      [athleteId]
    )
    const started = await asOwner(
      ownerUrl,
      `select status from providers.imports where athlete_id = $1`,
      [athleteId]
    )
    expect(recorded).toEqual([])
    expect(started).toEqual([])
    expect((await athletes.updateOf('user_synthetic')).import).toBeNull()
  })

  it("keeps an Athlete's progress and Activities from another Athlete", async () => {
    await waitForRows(
      ownerUrl,
      `select 1 from providers.imports where status = 'done'`,
      (rows) => rows.length > 0
    )

    const someoneElse = await athletes.updateOf('user_never_connected')

    expect(someoneElse.import).toBeNull()
    expect(someoneElse.activities.changed).toEqual([])
  })
})
