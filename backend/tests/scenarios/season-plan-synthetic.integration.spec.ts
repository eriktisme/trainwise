import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Command } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  AVAILABILITY,
  command,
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

describe('a Synthetic Athlete', () => {
  it('never gets a Draft from the jobs Worker, even with a Season Plan to draft again', async () => {
    const connection = await connect(workerUrl)
    try {
      await connection.asUser('user_synthetic_changes', async (user) => {
        const added = await addSyntheticAthlete(user)
        if (added.outcome !== 'added') throw new Error('Not added.')
      })
    } finally {
      await connection.close()
    }
    const theirs = uuidv7()
    await send('user_synthetic_changes', [
      command('setAvailability', AVAILABILITY),
      command('draftSeasonPlan', { id: theirs, startsOn: today() }),
      command('approveSeasonPlan', { id: theirs }),
    ])

    await send('user_synthetic_changes', [
      command('setAvailability', { ...AVAILABILITY, hoursPerWeek: 8 }),
    ])
    await planInputsSettled(ownerUrl, 'user_synthetic_changes', 2)

    expect(
      (await seasonPlanVersionsOf(ownerUrl, 'user_synthetic_changes')).map(
        ({ id }) => id
      )
    ).toEqual([theirs])
  })
})
