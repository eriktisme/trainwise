import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { keepTimeZone, signIn } from '@/domain/contexts/athletes'
import { todayOf } from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { goEasierOn } from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
const USER = 'user_night_goes_easier'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

/** An Athlete whose night, still at Intervals.icu, says to go easier today. */
const lowMorning = async (userId: string) => {
  const athletes = importing(environment, clerk)
  const connected = await athletes.connectAs(userId)
  await athletes.importEnded(connected)
  const today = await worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await keepTimeZone(athlete, 'UTC')
    const day = await todayOf(athlete)
    await goEasierOn(athlete, day)
    return day
  })
  // Tonight's resting heart rate, far above the made-up nights before it.
  await athletes.fake(`/_fake/wellness/${today}`, { restingHR: 70 })
  return { athleteId: connected.athleteId, today }
}

describe('an easier day when the night arrives', () => {
  it('is offered once the nightly pass brings a night that says to go easier, before the phone asks for an Update', async () => {
    const { athleteId, today } = await lowMorning(USER)

    await runCron(environment, NIGHTLY)

    const offered = await waitForRows(
      ownerUrl,
      `select p.reasons from planning.proposals p
       left join planning.proposal_answers a on a.proposal_id = p.id
       where p.athlete_id = '${athleteId}' and a.proposal_id is null`,
      (rows) => rows.length > 0
    )
    expect(offered[0]?.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'readiness',
          params: expect.objectContaining({ day: today }),
        }),
      ])
    )
  })

  it('is not offered once access ended', async () => {
    const { athleteId, today } = await lowMorning('user_night_without_access')
    await asOwner(
      ownerUrl,
      `insert into athletes.entitlements (athlete_id, ends_at) values ($1, now() - interval '1 day')`,
      [athleteId]
    )

    await runCron(environment, NIGHTLY)

    // Stored with the night, in the transaction that would offer it.
    await waitForRows(
      ownerUrl,
      `select 1 from wellness.measures where athlete_id = '${athleteId}' and day = '${today}' and measure = 'resting heart rate' and value = 70`,
      (rows) => rows.length > 0
    )
    expect(
      await asOwner(
        ownerUrl,
        'select 1 from planning.proposals where athlete_id = $1',
        [athleteId]
      )
    ).toEqual([])
  })
})
