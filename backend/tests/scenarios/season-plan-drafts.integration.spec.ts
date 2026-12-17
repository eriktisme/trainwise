import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Command } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordActivitiesFrom } from '@/domain/contexts/training'
import { connect } from '@/domain/db/connection'
import type { PlanInput } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { runCron } from '@/tests/jobs'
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
      recordActivitiesFrom(
        await signIn(user),
        { provider: 'intervals.icu', account: 'i100001' },
        [
          {
            providerActivityId: 'i1',
            sport: 'running',
            name: 'Easy run',
            startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
            durationSeconds: 2700,
            distanceMeters: 8000,
            averageHeartRate: 140,
            averagePower: null,
            trainingLoad: 40,
          },
        ]
      )
    )
  } finally {
    await connection.close()
  }
}

// The load of the Activities each Version's history holds.
const historyLoads = async (userId: string) =>
  (await seasonPlanVersionsOf(ownerUrl, userId)).map(({ engine_input }) =>
    (engine_input as PlanInput).recentActivities.map(
      ({ trainingLoad }) => trainingLoad
    )
  )

describe('setting up a first Season Plan', () => {
  it("keeps the Draft the phone asked for, lets the Athlete approve it, however the change's own Draft would differ, then drafts the run synced meanwhile on top", async () => {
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
    const versions = await seasonPlanVersionsOf(ownerUrl, 'user_onboards')

    expect(answer).toMatchObject({ status: 'accepted' })
    expect(await currentVersionOf(ownerUrl, 'user_onboards')).toBe(theirs)
    expect(versions.map(({ id }) => id)[0]).toBe(theirs)
    expect(versions[1]?.based_on_id).toBe(theirs)
    expect(await historyLoads('user_onboards')).toEqual([[], [40]])
  })
})

describe('an Activity synced after its plan was approved', () => {
  it('reaches the plan through a new Draft', async () => {
    const approved = uuidv7()
    await send('user_syncs_late', [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: approved, startsOn: today() }),
      command('approveSeasonPlan', { id: approved }),
    ])

    await importYesterday('user_syncs_late')
    // The hourly relay sends what the import asked for, as the sync job's own relay would.
    await runCron(environment, '0 * * * *')
    await planInputsSettled(ownerUrl, 'user_syncs_late', 2)
    const versions = await seasonPlanVersionsOf(ownerUrl, 'user_syncs_late')

    expect(versions[1]?.based_on_id).toBe(approved)
    expect(await historyLoads('user_syncs_late')).toEqual([[], [40]])
    expect(await currentVersionOf(ownerUrl, 'user_syncs_late')).toBe(approved)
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
