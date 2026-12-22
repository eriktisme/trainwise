import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Activity } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { command, sendCommands } from '@/tests/season-plans'

const USER = 'user_measures'
const NIGHTLY = '30 3 * * *'
const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athleteId: string
let athletes: ReturnType<typeof importing>
let activities: Activity[]
let cursor: string

// A real Athlete whose short history, inside the nightly catch-up's 14 days, was imported, then measured once the Import was done.
beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  // Eight, so a ride without a power meter is among them.
  await athletes.fake('/_fake/history', { count: 8 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
  await waitForRows(
    ownerUrl,
    `select 1 from training.activities where athlete_id = '${connection.athleteId}' and measured_at is not null`,
    (rows) => rows.length === 8
  )
  const update = await athletes.updateOf(USER)
  activities = update.activities.changed
  cursor = update.cursor
})

const one = (sport: Activity['sport'], has: (each: Activity) => boolean) => {
  const found = activities.find((each) => each.sport === sport && has(each))
  if (found === undefined) throw new Error(`No ${sport} to look at.`)
  return found
}

describe('an Activity in an Update', () => {
  it('carries its Provider, device and climb, a ride its power curve, and a run its Best Efforts and pace at each heart rate', () => {
    expect(one('cycling', (each) => each.averagePower !== null)).toMatchObject({
      provider: 'intervals.icu',
      deviceName: 'Garmin Edge 840',
      best20MinutePower: expect.any(Number),
      powerCurve: expect.arrayContaining([
        { seconds: 1200, watts: expect.any(Number) },
      ]),
    })
    expect(
      one('running', (each) => each.averageHeartRate !== null)
    ).toMatchObject({
      elevationGainMeters: expect.any(Number),
      paceByHeartRate: expect.arrayContaining([
        expect.objectContaining({ bpm: expect.any(Number) }),
      ]),
      timeInZones: expect.arrayContaining([
        { seconds: expect.any(Number), kind: 'easy' },
      ]),
      bestEfforts: expect.arrayContaining([
        { meters: 5000, seconds: expect.any(Number) },
      ]),
    })
  })
})

describe('a ride without power, measured', () => {
  it('carries an empty power curve, so the phone tells it from one not measured yet', () => {
    expect(one('cycling', (each) => each.averagePower === null)).toMatchObject({
      powerCurve: [],
      bestEfforts: null,
    })
    expect(one('strength', () => true)).toMatchObject({
      powerCurve: null,
      bestEfforts: null,
    })
  })
})

describe('rating how hard an Activity felt', () => {
  it("is kept beside what was measured, and the next Update brings it; another Athlete's Activity is not found", async () => {
    const run = one('running', () => true)

    const answers = await sendCommands(environment, clerk, USER, [
      command('rateEffort', { activityId: run.id, effort: 8 }),
    ])
    const others = await sendCommands(
      environment,
      clerk,
      'user_other_measures',
      [command('rateEffort', { activityId: run.id, effort: 2 })]
    )

    expect(answers).toMatchObject([{ status: 'accepted' }])
    expect(others).toMatchObject([
      { status: 'refused', reason: 'activity not found' },
    ])
    const next = await athletes.updateAfter(USER, cursor)
    expect(next.activities.changed).toMatchObject([
      { id: run.id, effort: 8, durationSeconds: run.durationSeconds },
    ])
  })
})

describe('hiding an Activity from Bests', () => {
  it("is kept on the Activity, all of it or one effort at a time, and the next Update brings it; another Athlete's Activity is not found", async () => {
    const ride = one('cycling', (each) => each.averagePower !== null)
    const latest = (await athletes.updateAfter(USER, cursor)).cursor
    const effort = (measure: number, hidden: boolean) =>
      command('hideBests', { activityId: ride.id, hidden, measure })

    const answers = await sendCommands(environment, clerk, USER, [
      command('hideBests', { activityId: ride.id, hidden: true }),
      effort(1200, true),
      effort(5, true),
      effort(1200, true),
      effort(5, false),
    ])
    const others = await sendCommands(environment, clerk, 'user_other_bests', [
      command('hideBests', { activityId: ride.id, hidden: false }),
    ])

    expect(answers.map(({ status }) => status)).toEqual(
      Array(5).fill('accepted')
    )
    expect(others).toMatchObject([
      { status: 'refused', reason: 'activity not found' },
    ])
    const next = await athletes.updateAfter(USER, latest)
    expect(next.activities.changed).toMatchObject([
      {
        id: ride.id,
        bestsHidden: true,
        hiddenEfforts: [1200],
        powerCurve: ride.powerCurve,
      },
    ])
  })
})

describe('time in zones of Activities measured before they were kept', () => {
  it("come from the next nightly run, without asking for a run's streams again, and the phone is sent them", async () => {
    await asOwner(
      ownerUrl,
      `update training.activities set time_in_zones = null where athlete_id = $1`,
      [athleteId]
    )
    const latest = (await athletes.updateAfter(USER, cursor)).cursor
    const { streamed } = await athletes.fake('/_fake/activities/requests')

    await runCron(environment, NIGHTLY)
    await waitForRows(
      ownerUrl,
      `select 1 from training.activities where athlete_id = '${athleteId}' and time_in_zones is not null and measured_at is not null`,
      (rows) => rows.length === activities.length
    )

    const next = await athletes.updateAfter(USER, latest)
    expect(next.activities.changed).toHaveLength(activities.length)
    expect(
      next.activities.changed.filter((each) => each.timeInZones === null)
    ).toEqual([])
    expect(
      next.activities.changed.find((each) => each.paceByHeartRate !== null)
    ).toBeDefined()
    expect(
      (await athletes.fake('/_fake/activities/requests')).streamed
    ).toEqual(streamed)
  })
})
