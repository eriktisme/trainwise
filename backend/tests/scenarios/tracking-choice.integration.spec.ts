import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { TrackingChoice } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addSyntheticAthlete, trackedUserOf } from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { command, sendCommands } from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let jobs: JobsConnection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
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

const choose = (userId: string, choice: TrackingChoice) =>
  sendCommands(environment, clerk, userId, [
    command('setTrackingChoice', { choice }),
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

describe('The setTrackingChoice Command', () => {
  it('lets the server send about an Athlete only while their latest choice is not denied', async () => {
    const user = 'user_chooses_tracking'
    await sendCommands(environment, clerk, user, [
      command('noop', { outcome: 'accept' }),
    ])
    const unheard = await trackedAs(user)

    const answers = [
      ...(await choose(user, 'granted')),
      ...(await choose(user, 'granted')),
    ]
    const granted = await trackedAs(user)
    await choose(user, 'denied')
    const denied = await trackedAs(user)
    await choose(user, 'undetermined')
    const undetermined = await trackedAs(user)

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    expect({ unheard, granted, denied, undetermined }).toEqual({
      unheard: undefined,
      granted: user,
      denied: undefined,
      undetermined: user,
    })
  })

  it('is refused for a setting iOS never reports', async () => {
    const answers = await sendCommands(environment, clerk, 'user_restricted', [
      {
        ...command('setTrackingChoice', { choice: 'granted' }),
        payload: { choice: 'restricted' },
      },
    ])

    expect(answers.map((answer) => Reflect.get(answer, 'reason'))).toEqual([
      'invalid payload',
    ])
  })

  it('never lets the server send about a Synthetic Athlete, whatever they chose', async () => {
    const user = 'user_synthetic_tracking'
    await worker.asUser(user, addSyntheticAthlete)

    await choose(user, 'granted')

    expect(await trackedAs(user)).toBeUndefined()
  })
})
