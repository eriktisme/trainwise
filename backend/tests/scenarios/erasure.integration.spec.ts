import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  type Command,
  CommandAnswers,
  type CommandName,
  type CommandPayload,
  ErasedAccount,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { migratedDatabase } from '@/tests/database'
import { handledOf, rowsOf } from '@/tests/erasure'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 12 })
})

const command = <N extends CommandName>(
  name: N,
  payload: CommandPayload<N>
): Command => ({
  id: uuidv7(),
  name,
  payload,
  createdAt: new Date().toISOString(),
})

// Everything an Athlete can tell TrainWise or have it bring in: a Connection, its Import, Activities, Thresholds, a Goal Event, Availability, time off, an approved Season Plan and the Workouts it sent, and the messages and Commands that carried them.
const athleteWithEverything = async (userId: string) => {
  const draft = uuidv7()
  const connection = await athletes.connectAs(userId)
  await athletes.importEnded(connection)
  const answers = CommandAnswers.parse(
    await (
      await athletes.as(userId, '/v1/commands', {
        method: 'POST',
        body: JSON.stringify({
          commands: [
            command('addGoalEvent', {
              id: uuidv7(),
              name: 'Autumn marathon',
              date: '2099-10-10',
              sport: 'running',
              distanceMeters: 42_195,
              priority: 'A',
              minimumTarget: { kind: 'finish' },
              stretchTarget: null,
            }),
            command('setAvailability', {
              hoursPerWeek: 6,
              preferredDays: [
                { day: 'tuesday', times: ['evening'] },
                { day: 'thursday', times: ['evening'] },
                { day: 'sunday', times: ['morning'] },
              ],
              doubleDays: [],
              gymAccess: false,
            }),
            command('addInterruption', {
              id: uuidv7(),
              type: 'surgery',
              startsOn: '2026-05-04',
              endsOn: '2026-05-31',
              restriction: 'no-training',
            }),
            command('draftSeasonPlan', {
              id: draft,
              startsOn: new Date().toISOString().slice(0, 10),
            }),
            command('approveSeasonPlan', { id: draft }),
          ],
        }),
      })
    ).json()
  ).answers
  expect(answers.map(({ status }) => status)).toEqual([
    'accepted',
    'accepted',
    'accepted',
    'accepted',
    'accepted',
  ])
  // Every message handled, those starting the Import and copying the Thresholds and those drafting after a change, so none lands mid-test.
  await waitForRows(
    ownerUrl,
    `select m.id from outbox.messages m
     left join outbox.handled_messages h on h.message_id = m.id
     where m.athlete_id = '${connection.athleteId}' and h.message_id is null`,
    (rows) => rows.length === 0
  )
  return connection.athleteId
}

// Both hold the one fake Intervals.icu account, so a deletion there leaves each a removed Activity's IDs, and a run today a Match.
const bothRemoveAnActivity = async (athleteIds: readonly string[]) => {
  const webhook = (type: string, ids = ['i9001']) =>
    athletes.fake('/_fake/webhooks/send', {
      to: `${environment.services.api?.url}/providers/intervals/webhook`,
      authorization: LOCAL_WEBHOOK_SECRET,
      events: ids.map((activityId) => ({ type, activityId })),
    })
  const stored = (count: number, table: string) =>
    waitForRows(
      ownerUrl,
      `select athlete_id from ${table} where provider_activity_id = 'i9001'`,
      (rows) => rows.length === count
    )
  await athletes.fake('/_fake/activities/upload', { id: 'i9001' })
  await athletes.fake('/_fake/activities/upload', { id: 'i9002' })
  await webhook('ACTIVITY_UPLOADED', ['i9001', 'i9002'])
  await stored(athleteIds.length, 'training.activities')
  await athletes.fake('/_fake/activities/i9001/delete', {})
  await webhook('ACTIVITY_DELETED')
  await stored(athleteIds.length, 'training.removed_activities')
  await waitForRows(
    ownerUrl,
    `select m.id from outbox.messages m
     left join outbox.handled_messages h on h.message_id = m.id
     where h.message_id is null and m.dead_at is null`,
    (rows) => rows.length === 0
  )
  // A Workout is missed only once its day has ended everywhere, and the Season Plan starts today.
  await asOwner(
    ownerUrl,
    `insert into training.missed_workouts (workout_id, athlete_id, date, sport)
     select gen_random_uuid(), id, current_date - 2, 'running' from unnest($1::uuid[]) as id`,
    [athleteIds]
  )
}

const tokens = async () =>
  (await athletes.fake('/_fake/tokens')) as {
    issued: string[]
    revoked: string[]
  }

describe('erasing an account', () => {
  it('revokes the token, deletes every row of that Athlete and none of another, and deletes the User at Clerk', async () => {
    const erased = await athleteWithEverything('user_erased')
    const kept = await athleteWithEverything('user_kept')
    await bothRemoveAnActivity([erased, kept])
    const [erasedToken, keptToken] = (await tokens()).issued
    const erasedHandled = await handledOf(ownerUrl, erased)
    const keptHandled = await handledOf(ownerUrl, kept)
    const before = await rowsOf(ownerUrl, erased, erasedHandled)
    const keptBefore = await rowsOf(ownerUrl, kept, keptHandled)

    const response = await athletes.as('user_erased', '/v1/me', {
      method: 'DELETE',
    })

    expect(response.status).toBe(200)
    expect(ErasedAccount.parse(await response.json())).toEqual({
      status: 'erased',
    })
    // The Athlete had rows in every table, so an empty one after proves its eraser ran.
    expect(Object.entries(before).filter(([, count]) => count === 0)).toEqual(
      []
    )
    expect(
      Object.entries(await rowsOf(ownerUrl, erased, erasedHandled)).filter(
        ([, count]) => count > 0
      )
    ).toEqual([])
    expect(await rowsOf(ownerUrl, kept, keptHandled)).toEqual(keptBefore)
    expect((await tokens()).revoked).toEqual([erasedToken])
    expect(keptToken).toBeDefined()
    expect(await athletes.fake('/_fake/clerk/deleted')).toEqual({
      deleted: ['user_erased'],
    })
  })
})
