import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import type { Command } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import type { PlanInput } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

onFixedWeekday()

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

describe('The chooseSports Command', () => {
  it('is accepted with its Strength Focus, reaches the phone in an Update, and the next Draft plans from it', async () => {
    const draft = uuidv7()

    const answers = await send('user_chooses_sports', [
      command('setAvailability', AVAILABILITY),
      command('chooseSports', {
        sports: ['strength', 'cycling'],
        strengthFocus: 'full body',
      }),
      command('draftSeasonPlan', { id: draft, startsOn: today() }),
    ])
    const page = await firstPage('user_chooses_sports')
    const [stored] = await asOwner(
      ownerUrl,
      'select engine_input from planning.season_plan_versions where id = $1',
      [draft]
    )

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    expect(page.chosenSports).toEqual({
      sports: ['cycling', 'strength'],
      strengthFocus: 'full body',
    })
    expect(stored?.engine_input as PlanInput | undefined).toMatchObject({
      sports: ['cycling', 'strength'],
      strengthFocus: 'full body',
    })
  })

  it('is refused without running or cycling, and stores nothing', async () => {
    const strengthOnly = command('chooseSports', { sports: ['strength'] })

    const answers = await send('user_lifts_only', [strengthOnly])
    const page = await firstPage('user_lifts_only')

    expect(answers).toEqual([
      {
        id: strengthOnly.id,
        status: 'refused',
        reason: 'no endurance sport',
        message: 'Choose Run, Ride or both.',
      },
    ])
    expect(page.chosenSports).toBeNull()
  })
})
