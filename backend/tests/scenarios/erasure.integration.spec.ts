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
import { migratedDatabase } from '@/tests/database'
import { handledOf, rowsOf } from '@/tests/erasure'
import { importing } from '@/tests/importing'
import { waitForRows } from '@/tests/jobs'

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

// Everything an Athlete can tell TrainWise or have it bring in: a Connection, its Import, Activities, Thresholds, a Goal Event, Availability, time off, and the messages and Commands that carried them.
const athleteWithEverything = async (userId: string) => {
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
              preferredDays: [{ day: 'sunday', times: ['morning'] }],
              doubleDays: [],
              gymAccess: false,
            }),
            command('addInterruption', {
              id: uuidv7(),
              type: 'surgery',
              startsOn: '2026-05-04',
              endsOn: null,
              restriction: 'no-training',
            }),
          ],
        }),
      })
    ).json()
  ).answers
  expect(answers.map(({ status }) => status)).toEqual([
    'accepted',
    'accepted',
    'accepted',
  ])
  // Both messages connecting records, starting the Import and copying the Thresholds, handled.
  await waitForRows(
    ownerUrl,
    `select h.message_id from outbox.handled_messages h
     join outbox.messages m on m.id = h.message_id
     where m.athlete_id = '${connection.athleteId}'`,
    (rows) => rows.length >= 2
  )
  return connection.athleteId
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
