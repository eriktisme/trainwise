import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Command } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { runCron } from '@/tests/jobs'
import {
  AVAILABILITY,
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
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      // No burst of changes here, so nothing waits to settle.
      seasonPlanDraftDelaySeconds: '0',
    },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
})

const send = (userId: string, commands: readonly Command[]) =>
  sendCommands(environment, clerk, userId, commands)

describe('an Activity synced after its plan was approved', () => {
  it('reaches the plan through a new Draft', async () => {
    const approved = uuidv7()
    await send('user_syncs_late', [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: approved, startsOn: today() }),
      command('approveSeasonPlan', { id: approved }),
    ])
    // So the Availability's own redraft is done before the run syncs.
    await planInputsSettled(ownerUrl, 'user_syncs_late', 1)

    await importLateRuns(workerUrl, 'user_syncs_late')
    // The hourly relay sends what the import asked for, as the sync job's own relay would.
    await runCron(environment, '0 * * * *')
    await planInputsSettled(ownerUrl, 'user_syncs_late', 2)
    const versions = await seasonPlanVersionsOf(ownerUrl, 'user_syncs_late')

    expect(versions[1]?.based_on_id).toBe(approved)
    expect(await historyLoads(ownerUrl, 'user_syncs_late')).toEqual([
      [],
      [40, 25],
    ])
    expect(await currentVersionOf(ownerUrl, 'user_syncs_late')).toBe(approved)
  })
})
