import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Command } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import type { PlanInput } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  AVAILABILITY,
  busyTimeOff,
  command,
  currentVersionOf,
  historyLoads,
  importLateRuns,
  planInputsSettled,
  seasonPlanVersionsOf,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
})

const send = (userId: string, commands: readonly Command[]) =>
  sendCommands(environment, clerk, userId, commands)

describe('setting up a first Season Plan', () => {
  it("keeps the Draft the phone asked for, lets the Athlete approve it, however the change's own Draft would differ, then drafts the run synced meanwhile on top", async () => {
    const theirs = uuidv7()
    await send('user_onboards', [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: theirs, startsOn: today() }),
    ])
    await importLateRuns(workerUrl, 'user_onboards')

    await planInputsSettled(ownerUrl, 'user_onboards', 1)
    const [answer] = await send('user_onboards', [
      command('approveSeasonPlan', { id: theirs }),
    ])
    const versions = await seasonPlanVersionsOf(ownerUrl, 'user_onboards')

    expect(answer).toMatchObject({ status: 'accepted' })
    expect(await currentVersionOf(ownerUrl, 'user_onboards')).toBe(theirs)
    expect(versions.map(({ id }) => id)[0]).toBe(theirs)
    expect(versions[1]?.based_on_id).toBe(theirs)
    expect(await historyLoads(ownerUrl, 'user_onboards')).toEqual([
      [],
      [40, 25],
    ])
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
