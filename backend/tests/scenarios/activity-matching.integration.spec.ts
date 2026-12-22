import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { workoutsPlannedBetween } from '@/domain/contexts/planning'
import type { PlannedWorkout } from '@/domain/contexts/training'
import { connect } from '@/domain/db/connection'
import { messageIdFor } from '@/domain/outbox'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
const USER = 'user_matching'
const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string
let workout: PlannedWorkout

const sendWebhook = (activityId: string, timestamp: string) =>
  athletes.fake('/_fake/webhooks/send', {
    to: `${environment.services.api?.url}/providers/intervals/webhook`,
    secret: LOCAL_WEBHOOK_SECRET,
    events: [{ type: 'ACTIVITY_UPLOADED', activityId, timestamp }],
  })

const matchOf = (providerActivityId: string) =>
  `select m.status, m.workout_id from training.activity_matches m
   join training.activities a on a.id = m.activity_id
   where a.provider_activity_id = '${providerActivityId}'`

// Recorded in the transaction that stores the Activity, so it is there once the sync is handled.
const askedForMatching = () =>
  asOwner(
    ownerUrl,
    `select id from outbox.messages where type = 'match activities' and athlete_id = $1`,
    [athleteId]
  )

// A real Athlete with a little history, an approved Season Plan, and the first endurance Workout in it.
beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 6 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
  const plan = uuidv7()
  await sendCommands(environment, clerk, USER, [
    command('setAvailability', AVAILABILITY),
    command('draftSeasonPlan', { id: plan, startsOn: today() }),
    command('approveSeasonPlan', { id: plan }),
  ])
  const api = await connect(database.workerUrl)
  const planned = await api
    .asUser(USER, async (user) =>
      workoutsPlannedBetween(await signIn(user), today(), inDays(14))
    )
    .finally(() => api.close())
  const first = planned
    .flatMap((day) => day.workouts)
    .find((each) => each.seconds !== null && each.sport === 'running')
  if (first === undefined) throw new Error('No run is planned.')
  workout = first
})

describe('an Activity the watch synced', () => {
  it('is matched to the Workout it carried out, which the next Update brings', async () => {
    await athletes.fake('/_fake/activities/upload', {
      id: 'i701',
      type: 'Run',
      startedAt: `${workout.date}T10:00:00Z`,
      moving: workout.seconds,
      intervals: [{ type: 'WORK', moving_time: workout.seconds ?? 0 }],
    })

    await sendWebhook('i701', '2027-01-12T18:00:00.000+00:00')
    await waitForRows(ownerUrl, matchOf('i701'), (rows) => rows.length === 1)
    const update = await athletes.updateOf(USER)

    expect(
      update.activities.changed.find((each) => each.name === 'Uploaded Run')
        ?.match
    ).toMatchObject({
      status: 'matched',
      workoutId: workout.id,
      workoutDate: workout.date,
      comparison: { completion: 'completed' },
    })
  })

  it('asks for no matching again when the same Activity arrives unchanged', async () => {
    const before = await askedForMatching()

    await sendWebhook('i701', '2027-01-12T18:05:00.000+00:00')
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.type = 'sync activity' and m.payload->>'activityId' = 'i701'`,
      (rows) => rows.length === 2
    )

    expect(await askedForMatching()).toEqual(before)
  })

  it('waits for the Athlete when it matches nothing, and takes their answer as a Command', async () => {
    await athletes.fake('/_fake/activities/upload', {
      id: 'i702',
      type: 'Ride',
      name: 'Ride to work',
      startedAt: `${workout.date}T07:00:00Z`,
    })
    await sendWebhook('i702', '2027-01-12T19:00:00.000+00:00')
    await waitForRows(ownerUrl, matchOf('i702'), (rows) =>
      rows.some((row) => row.status === 'unmatched')
    )
    const { changed } = (await athletes.updateOf(USER)).activities
    const ride = changed.find((each) => each.name === 'Ride to work')
    const run = changed.find((each) => each.name === 'Uploaded Run')
    if (ride === undefined || run === undefined) throw new Error('Not here.')

    const answers = await sendCommands(environment, clerk, USER, [
      command('explainActivity', {
        activityId: ride.id,
        answer: 'not-training',
      }),
      command('explainActivity', { activityId: run.id, answer: 'extra' }),
    ])

    expect(answers.map(({ status }) => status)).toEqual(['accepted', 'refused'])
    expect(answers[1]).toMatchObject({ reason: 'activity not waiting' })
    expect(await asOwner(ownerUrl, matchOf('i702'))).toEqual([
      { status: 'not-training', workout_id: null },
    ])
  })

  it('is matched again once a new plan is approved, to the same Workout on the same day and place', async () => {
    const handled = `select m.id from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.type = 'match activities' and m.athlete_id = '${athleteId}'`
    const before = (await asOwner(ownerUrl, handled)).length
    const plan = uuidv7()

    await sendCommands(environment, clerk, USER, [
      command('draftSeasonPlan', { id: plan, startsOn: today() }),
      command('approveSeasonPlan', { id: plan }),
    ])
    await waitForRows(ownerUrl, handled, (rows) => rows.length > before)

    expect(await asOwner(ownerUrl, matchOf('i701'))).toEqual([
      { status: 'matched', workout_id: workout.id },
    ])
  })

  it('is asked for every night for each real Athlete with an approved plan, connected or not', async () => {
    const unconnected = 'user_matching_unconnected'
    await sendCommands(environment, clerk, unconnected, [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: uuidv7(), startsOn: today() }),
    ])
    const [draft] = await asOwner(
      ownerUrl,
      `select v.id, v.athlete_id from planning.season_plan_versions v
       join athletes.athletes a on a.id = v.athlete_id where a.user_id = $1`,
      [unconnected]
    )
    if (draft === undefined) throw new Error('No Draft.')
    await sendCommands(environment, clerk, unconnected, [
      command('approveSeasonPlan', { id: draft.id }),
    ])

    await runCron(environment, NIGHTLY)

    const nightly = (athlete: string) =>
      `select 1 from outbox.messages where id = '${messageIdFor(`match-activities:${athlete}:${today()}`)}'`
    // One message per Athlete, each recorded on its own, so each is waited for.
    await waitForRows(
      ownerUrl,
      nightly(draft.athlete_id),
      (rows) => rows.length === 1
    )
    await waitForRows(ownerUrl, nightly(athleteId), (rows) => rows.length === 1)
  })
})
