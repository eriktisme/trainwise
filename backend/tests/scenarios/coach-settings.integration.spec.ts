import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { DEFAULT_COACH_SETTINGS, UpdatePage } from '@repo/contracts'
import type { Command } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { command, sendCommands } from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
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
  it('keeps what each of two phones changed, and every phone gets both in an Update', async () => {
    const answers = await send('user_sets_coach', [
      command('setCoachSettings', { quietFrom: '21:30' }),
      command('setCoachSettings', { prepareProposals: false }),
      command('setCoachSettings', {
        notifyCheckIns: false,
        notifyInsights: false,
        notifyWeeklyReview: false,
        notifyWorkoutReviews: false,
      }),
    ])
    const page = await firstPage('user_sets_coach')

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    expect(page.coachSettings).toEqual({
      ...DEFAULT_COACH_SETTINGS,
      quietFrom: '21:30',
      prepareProposals: false,
      notifyCheckIns: false,
      notifyInsights: false,
      notifyWeeklyReview: false,
      notifyWorkoutReviews: false,
    })
  })

  it('asks for the Missed Workouts to be answered once preparing Proposals is turned back on', async () => {
    await send('user_turns_back_on', [
      command('setCoachSettings', { prepareProposals: false }),
      command('setCoachSettings', { prepareProposals: true }),
      command('setCoachSettings', { prepareProposals: true }),
    ])
    const messages = await asOwner(
      ownerUrl,
      `select m.type from outbox.messages m join athletes.athletes a on a.id = m.athlete_id
       where a.user_id = 'user_turns_back_on' and m.type = 'answer missed workouts'`
    )

    expect(messages).toHaveLength(1)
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
