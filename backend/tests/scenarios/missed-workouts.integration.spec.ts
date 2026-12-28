import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  currentSeasonPlanOf,
  draftProposal,
  draftSeasonPlan,
  keyedWorkoutsOf,
} from '@/domain/contexts/planning'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { type QueuedMessage, recordMessage } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { AVAILABILITY, halfMarathon, inDays, today } from '@/tests/season-plans'
import { NO_LAUNCH } from '@/tests/launch'

import { deliverMissedWorkout } from '../../workers/jobs/src/missed-workouts'

const USER = 'user_missed_then_done'
let ownerUrl: string
let worker: Connection
let jobs: JobsConnection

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

/*
 * An approved Season Plan with a Proposal answering a Missed Workout still
 * waiting, and the message training records once that Workout is no longer
 * missed, as a late Activity leaves it.
 */
const noLongerMissed = (): Promise<{
  proposal: string
  message: QueuedMessage
}> =>
  worker.asUser(USER, async (user) => {
    const athlete = await signIn(user)
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    const current = await currentSeasonPlanOf(athlete)
    if (current === null) throw new Error('No Season Plan was approved.')
    const easy = keyedWorkoutsOf(current.plan).find(
      ({ workout }) => workout.kind === 'easy' && workout.date > inDays(2)
    )
    if (easy === undefined)
      throw new Error('The plan has no easy Workout to give up.')
    const proposal = uuidv7()
    const workoutId = uuidv7()
    const date = today()
    const drafted = await draftProposal(athlete, {
      id: proposal,
      changes: [{ before: easy.key, after: null }],
      reasons: [
        {
          code: 'missed-workout',
          params: { date, workout: workoutId },
        },
      ],
    })
    if (drafted.status !== 'drafted')
      throw new Error(`Not drafted: ${drafted.status}.`)
    const message = {
      id: uuidv7(),
      type: 'workout no longer missed' as const,
      athleteId: athlete.athleteId,
      payload: { workoutId, date },
    }
    await recordMessage(athlete, message)
    return { proposal, message }
  })

describe('a Workout no longer missed', () => {
  it('withdraws the Proposal still waiting to answer it, once, however often its message is delivered', async () => {
    const { proposal, message } = await noLongerMissed()

    const first = await deliverMissedWorkout(jobs, message, NO_LAUNCH)
    const second = await deliverMissedWorkout(jobs, message, NO_LAUNCH)
    const answers = await asOwner(
      ownerUrl,
      'select answer from planning.proposal_answers where proposal_id = $1',
      [proposal]
    )

    expect(first).toEqual({
      delivered: 'handled',
      outcome: 'nothing missed, 1 withdrawn',
    })
    expect(second.delivered).toBe('duplicate')
    expect(answers).toEqual([{ answer: 'withdrawn' }])
    // Approving the Season Plan asked for its open Missed Workouts to be answered again.
    expect(
      await asOwner(
        ownerUrl,
        `select 1 from outbox.messages m join athletes.athletes a on a.id = m.athlete_id
         where a.user_id = $1 and m.type = 'answer missed workouts'`,
        [USER]
      )
    ).toHaveLength(1)
  })
})
