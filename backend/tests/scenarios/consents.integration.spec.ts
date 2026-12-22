import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Consent } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete, trackedUserOf } from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { command, sendCommands, today } from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let jobs: JobsConnection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  worker = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(async () => {
  await worker.close()
  await jobs.close()
})

const answer = (userId: string, consent: Consent, agreed: boolean) =>
  sendCommands(environment, clerk, userId, [
    command('answerConsent', { consent, agreed, wording: 1 }),
  ])

const athleteOf = (userId: string): Promise<string> =>
  worker.asUser(userId, async ({ tx }) => {
    const { rows } = await tx.execute<{ id: string }>(
      'select athletes.current_athlete_id() as id'
    )
    const id = rows[0]?.id
    if (id === undefined) throw new Error('No Athlete.')
    return id
  })

const trackedAs = async (userId: string): Promise<string | undefined> => {
  const athleteId = await athleteOf(userId)
  return jobs.acrossAthletes((tx) => trackedUserOf(tx, athleteId))
}

describe('The answerConsent Command', () => {
  it('lets the server send about an Athlete only once they allowed it, never on the iPhone’s setting', async () => {
    const user = 'user_answers_app_use'
    await sendCommands(environment, clerk, user, [
      command('setTrackingChoice', { choice: 'granted' }),
    ])
    const unanswered = await trackedAs(user)

    const answers = [
      ...(await answer(user, 'app use', true)),
      ...(await answer(user, 'app use', true)),
    ]
    const allowed = await trackedAs(user)
    await answer(user, 'app use', false)
    const refused = await trackedAs(user)

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    expect({ unanswered, allowed, refused }).toEqual({
      unanswered: undefined,
      allowed: user,
      refused: undefined,
    })
  })

  it('is refused for taking back the health data agreement', async () => {
    const answers = await answer(
      'user_withdraws_health_data',
      'health data',
      false
    )

    expect(answers.map((each) => Reflect.get(each, 'reason'))).toEqual([
      'withdrawn by deleting the account',
    ])
  })

  it('keeps no Apple Health summary until the Athlete agrees to the use of their health data, then takes the same one', async () => {
    const user = 'user_agrees_late'
    const summary = command('recordWellness', {
      provider: 'apple health',
      values: [{ day: today(), measure: 'resting heart rate', value: 48 }],
    })

    const before = await sendCommands(environment, clerk, user, [summary])
    await answer(user, 'health data', true)
    const after = await sendCommands(environment, clerk, user, [summary])

    expect(before).toMatchObject([
      { status: 'refused', reason: 'no health data agreement' },
    ])
    expect(after).toMatchObject([{ status: 'accepted' }])
  })

  it('never lets the server send about a Synthetic Athlete, whatever they answered', async () => {
    const user = 'user_synthetic_app_use'
    await worker.asUser(user, addSyntheticAthlete)

    await answer(user, 'app use', true)

    expect(await trackedAs(user)).toBeUndefined()
  })
})
