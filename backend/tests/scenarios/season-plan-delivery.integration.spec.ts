import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import { approveSeasonPlan, draftSeasonPlan } from '@/domain/contexts/planning'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { type QueuedMessage, recordMessage } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { AVAILABILITY, seasonPlanVersionsOf, today } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'
import { NO_LAUNCH } from '@/tests/launch'

import { deliverSeasonPlanInputsChanged } from '../../workers/jobs/src/season-plans'

// Delivered here as the queue would hand each message over, so a test can deliver one twice or after another died.
let ownerUrl: string
let worker: Connection
let jobs: JobsConnection

onFixedWeekday()

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(async () => {
  await worker.close()
  await jobs.close()
})

/** An Athlete with an approved Season Plan, as the phone would leave them. */
const withApprovedPlan = async (userId: string): Promise<void> => {
  const id = uuidv7()
  await worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await setAvailability(athlete, AVAILABILITY)
    await draftSeasonPlan(athlete, { id, startsOn: today() })
    await approveSeasonPlan(athlete, { id })
  })
}

/** Changes the Availability and records the message the API would, in one transaction. */
const change = (userId: string, hoursPerWeek: number): Promise<QueuedMessage> =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await setAvailability(athlete, { ...AVAILABILITY, hoursPerWeek })
    const message = {
      id: uuidv7(),
      type: 'season plan inputs changed' as const,
      athleteId: athlete.athleteId,
      payload: {},
    }
    await recordMessage(athlete, message)
    return message
  })

const versionCount = async (userId: string) =>
  (await seasonPlanVersionsOf(ownerUrl, userId)).length

describe('delivering a season plan inputs changed message', () => {
  it('drafts once, however often the same message is delivered', async () => {
    await withApprovedPlan('user_delivered_twice')
    const message = await change('user_delivered_twice', 8)

    const first = await deliverSeasonPlanInputsChanged(jobs, message, NO_LAUNCH)
    const second = await deliverSeasonPlanInputsChanged(
      jobs,
      message,
      NO_LAUNCH
    )

    expect(first).toEqual({ delivered: 'handled', outcome: 'drafted' })
    expect(second.delivered).toBe('duplicate')
    expect(await versionCount('user_delivered_twice')).toBe(2)
  })

  it('drafts nothing for a message already handled, since the Draft and its record commit together', async () => {
    await withApprovedPlan('user_handled_before')
    const message = await change('user_handled_before', 8)
    await asOwner(
      ownerUrl,
      'insert into outbox.handled_messages (message_id) values ($1)',
      [message.id]
    )

    const delivered = await deliverSeasonPlanInputsChanged(
      jobs,
      message,
      NO_LAUNCH
    )

    expect(delivered.delivered).toBe('duplicate')
    expect(await versionCount('user_handled_before')).toBe(1)
  })

  it('drafts when the only later message died, since that one will never draft', async () => {
    await withApprovedPlan('user_later_died')
    const message = await change('user_later_died', 8)
    const later = await change('user_later_died', 9)
    await asOwner(
      ownerUrl,
      'update outbox.messages set dead_at = now() where id = $1',
      [later.id]
    )

    const delivered = await deliverSeasonPlanInputsChanged(
      jobs,
      message,
      NO_LAUNCH
    )

    expect(delivered.outcome).toBe('drafted')
    expect(await versionCount('user_later_died')).toBe(2)
  })
})
