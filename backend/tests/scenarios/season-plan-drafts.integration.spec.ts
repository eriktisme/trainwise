import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Command } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import { connect } from '@/domain/db/connection'
import type { PlanInput } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  AVAILABILITY,
  busyTimeOff,
  command,
  currentVersionOf,
  planInputsSettled,
  seasonPlanVersionsOf,
  sendCommands,
  today,
} from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
})

const send = (userId: string, commands: readonly Command[]) =>
  sendCommands(environment, clerk, userId, commands)

// Imported from a Provider while the change waits, so what the engine reads moves on after the phone's Draft.
const importYesterday = async (userId: string) => {
  const connection = await connect(workerUrl)
  try {
    await connection.asUser(userId, async (user) =>
      recordActivities(await signIn(user), [
        {
          id: uuidv7(),
          sport: 'running',
          name: 'Easy run',
          startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
          durationSeconds: 2700,
          distanceMeters: 8000,
          averageHeartRate: 140,
          averagePower: null,
          trainingLoad: 40,
        },
      ])
    )
  } finally {
    await connection.close()
  }
}

describe('setting up a first Season Plan', () => {
  it("keeps the Draft the phone asked for, and lets the Athlete approve it, however the change's own Draft would differ", async () => {
    const theirs = uuidv7()
    await send('user_onboards', [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: theirs, startsOn: today() }),
    ])
    await importYesterday('user_onboards')

    await planInputsSettled(ownerUrl, 'user_onboards', 1)
    const [answer] = await send('user_onboards', [
      command('approveSeasonPlan', { id: theirs }),
    ])

    expect(answer).toMatchObject({ status: 'accepted' })
    expect(
      (await seasonPlanVersionsOf(ownerUrl, 'user_onboards')).map(
        ({ id }) => id
      )
    ).toEqual([theirs])
  })
})

describe('changing time off', () => {
  it('makes a new Draft and leaves the approved Season Plan as it was until the Athlete approves', async () => {
    const approved = uuidv7()
    const holiday = uuidv7()
    await send('user_takes_time_off', [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: approved, startsOn: today() }),
      command('approveSeasonPlan', { id: approved }),
    ])
    const [before] = await seasonPlanVersionsOf(ownerUrl, 'user_takes_time_off')

    await send('user_takes_time_off', [
      command('addInterruption', busyTimeOff(holiday, 13)),
    ])
    await planInputsSettled(ownerUrl, 'user_takes_time_off', 2)
    const versions = await seasonPlanVersionsOf(ownerUrl, 'user_takes_time_off')

    expect(versions).toHaveLength(2)
    expect(versions[0]).toEqual(before)
    expect(versions[1]?.based_on_id).toBe(approved)
    const input = versions[1]?.engine_input as PlanInput | undefined
    expect(input?.interruptions.map(({ id }) => id)).toEqual([holiday])
    expect(input?.startsOn).toBe(today())
    expect(await currentVersionOf(ownerUrl, 'user_takes_time_off')).toBe(
      approved
    )
  })
})
