import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { DEFAULT_COACH_SETTINGS, UpdatePage } from '@repo/contracts'
import type { Command } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { command, sendCommands } from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
})

const send = (userId: string, commands: readonly Command[]) =>
  sendCommands(environment, clerk, userId, commands)

const firstPage = async (userId: string): Promise<UpdatePage> => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  expect(response.status).toBe(200)
  return UpdatePage.parse(await response.json())
}

describe('The setCoachSettings Command', () => {
  it('is accepted, and the newest settings reach every phone in an Update', async () => {
    const quiet = { ...DEFAULT_COACH_SETTINGS, quietFrom: '21:30' }
    const latest = { ...quiet, prepareProposals: false, dailyReminder: true }

    const answers = await send('user_sets_coach', [
      command('setCoachSettings', quiet),
      command('setCoachSettings', latest),
    ])
    const page = await firstPage('user_sets_coach')

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    expect(page.coachSettings).toEqual(latest)
  })

  it('is refused for a time that is not on a clock, and stores nothing', async () => {
    const answers = await send('user_sets_bad_time', [
      command('setCoachSettings', {
        ...DEFAULT_COACH_SETTINGS,
        reminderAt: '25:00',
      }),
    ])
    const page = await firstPage('user_sets_bad_time')

    expect(answers.map(({ status }) => status)).toEqual(['refused'])
    expect(page.coachSettings).toBeNull()
  })
})
