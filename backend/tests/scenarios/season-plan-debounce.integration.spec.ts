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
  inDays,
  planInputsSettled,
  seasonPlanVersionsOf,
  sendCommands,
  today,
} from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const send = (userId: string, commands: readonly Command[]) =>
  sendCommands(environment, clerk, userId, commands)

/*
 * The local wait before a change drafts is 2 seconds. Changes 1.5 seconds
 * apart keep the burst going, while the first change's own Draft, were it
 * made, would come before the last change and miss it.
 */
const BETWEEN_CHANGES_MS = 1500

const pause = () =>
  new Promise((resolve) => setTimeout(resolve, BETWEEN_CHANGES_MS))

describe('a burst of changes', () => {
  it('makes one Draft, from the last of them, even when it lasts longer than the wait', async () => {
    const first = uuidv7()
    const away = uuidv7()
    await send('user_changes_a_lot', [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: first, startsOn: today() }),
      command('approveSeasonPlan', { id: first }),
    ])

    await send('user_changes_a_lot', [
      command('addInterruption', busyTimeOff(away, 13)),
    ])
    await pause()
    await send('user_changes_a_lot', [
      command('changeInterruption', busyTimeOff(away, 20)),
    ])
    await pause()
    await send('user_changes_a_lot', [
      command('changeInterruption', busyTimeOff(away, 27)),
    ])
    await planInputsSettled(ownerUrl, 'user_changes_a_lot', 4)
    const versions = await seasonPlanVersionsOf(ownerUrl, 'user_changes_a_lot')

    expect(versions.map(({ id }) => id)).toEqual([first, expect.any(String)])
    const input = versions[1]?.engine_input as PlanInput | undefined
    expect(input?.interruptions).toEqual([
      expect.objectContaining({ id: away, endsOn: inDays(27) }),
    ])
  })
})
