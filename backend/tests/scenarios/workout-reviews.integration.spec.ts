import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import { workoutReviewIdsOf } from '@/domain/contexts/coaching/domain/workout-review'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import {
  matchActivities,
  type PlannedWorkout,
  recordActivities,
} from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { messageIdFor } from '@/domain/outbox'
import { agreeTo } from '@/tests/consents'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner, waitForRows } from '@/tests/jobs'
import { objectiveLine } from '@/tests/logs'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let worker: Connection

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

/*
 * An approved Season Plan, and the first run of its first week done cut
 * short and matched as the jobs Worker matches once the watch syncs, so
 * an Activity Question about it waits for the Athlete's answer.
 */
const cutShort = async (
  userId: string
): Promise<{
  athleteId: string
  activityId: string
  workout: PlannedWorkout
}> =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await agreeTo(athlete, 'coach')
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    const planned = (day: string, until: string) =>
      workoutsPlannedBetween(athlete, day, until)
    const [workout] = (await planned(today(), inDays(7)))
      .flatMap((day) => day.workouts)
      .filter(({ sport, seconds }) => sport === 'running' && seconds !== null)
    if (workout === undefined) throw new Error('No run in the first week.')
    const activityId = uuidv7()
    await recordActivities(athlete, [
      {
        id: activityId,
        sport: 'running',
        name: 'Run',
        startedAt: new Date(`${workout.date}T07:00:00Z`),
        durationSeconds: Math.round((workout.seconds ?? 0) * 0.6),
        distanceMeters: null,
        averageHeartRate: null,
        averagePower: null,
        trainingLoad: workout.trainingLoad ?? 0,
      },
    ])
    await matchActivities(athlete, planned, null, {
      from: workout.date,
      until: workout.date,
    })
    return { athleteId: athlete.athleteId, activityId, workout }
  })

// Far from what the Workout intends, either way.
const farFrom = ({ effort }: PlannedWorkout) => ((effort ?? 0) >= 6 ? 1 : 10)

const update = async (userId: string): Promise<UpdatePage> => {
  const response = await fetch(
    `${environment.services.api?.url}/v1/updates?coachTurns=1`,
    { headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` } }
  )
  expect(response.status).toBe(200)
  return UpdatePage.parse(await response.json())
}

const reviewTurns = (athleteId: string) =>
  `select outcome, cost_micros from coaching.turns
   where athlete_id = '${athleteId}' and activity_id is not null order by asked_at`

describe('the Coach, after a finished Workout stands out', () => {
  it('writes a Workout Review once the question about it is answered, with one Proposal waiting, and adds to it once after a rating that changes it', async () => {
    const user = 'user_reviewed'
    const { athleteId, activityId, workout } = await cutShort(user)
    const asked = await asOwner(
      ownerUrl,
      `select 1 from outbox.messages where type = 'write workout review' and athlete_id = $1`,
      [athleteId]
    )

    await sendCommands(environment, clerk, user, [
      command('answerActivityQuestion', { activityId, answer: 'on-purpose' }),
    ])
    await waitForRows(
      ownerUrl,
      reviewTurns(athleteId),
      (rows) => rows.length === 1 && rows[0]?.outcome === 'answered'
    )
    await sendCommands(environment, clerk, user, [
      command('rateEffort', { activityId, effort: farFrom(workout) }),
    ])
    await waitForRows(
      ownerUrl,
      reviewTurns(athleteId),
      (rows) => rows.length === 2 && rows[1]?.outcome === 'answered'
    )
    const page = await update(user)
    const reviews = (page.coachTurns ?? []).filter(
      (turn) => turn.activityId === activityId
    )

    expect(asked).toEqual([])
    expect(reviews.map(({ question }) => question)).toEqual([
      'What stood out in this Workout',
      'What how hard it felt changes',
    ])
    expect(reviews[0]?.proposalIds).toHaveLength(1)
    expect(page.proposals?.map(({ id }) => id)).toContain(
      reviews[0]?.proposalIds[0]
    )
    expect(reviews[1]?.proposalIds).toEqual([])
    expect(
      new Set(reviews.map(({ conversationId }) => conversationId)).size
    ).toBe(1)
  })

  it('writes a review, and adds to it, whose first try stopped part-way, but only once that try can no longer be running', async () => {
    const held = 500_000
    const firstTryStopped = async (
      user: string,
      { athleteId, activityId, workout }: Awaited<ReturnType<typeof cutShort>>,
      part: 'review' | 'review-again'
    ) => {
      const { id, againId, conversationId } = workoutReviewIdsOf(activityId)
      const turnId = part === 'review' ? id : againId
      const keepTurn = (turn: string, outcome: string | null, micros: number) =>
        asOwner(
          ownerUrl,
          `insert into coaching.turns (id, athlete_id, conversation_id, question, activity_id, outcome, held_micros, asked_at, started_at)
           values ($1, $2, $3, 'Asked before', $4, $5, $6, $7, $7)`,
          [
            turn,
            athleteId,
            conversationId,
            activityId,
            outcome,
            micros,
            // The test's clock, as the jobs Worker reads it, never Postgres's.
            new Date(),
          ]
        )
      if (part === 'review-again') await keepTurn(id, 'answered', 0)
      // As a try that has just begun leaves it, one call to the model under way.
      await keepTurn(turnId, null, held)
      const turn = `select outcome, cost_micros, held_micros from coaching.turns where id = '${turnId}'`

      await sendCommands(environment, clerk, user, [
        command('answerActivityQuestion', { activityId, answer: 'on-purpose' }),
        ...(part === 'review-again'
          ? [command('rateEffort', { activityId, effort: farFrom(workout) })]
          : []),
      ])
      const messageId = messageIdFor(`workout-${part}:${activityId}`)
      await objectiveLine(
        'jobs',
        'message delayed',
        (line) => line.messageId === messageId
      )
      const running = await asOwner(ownerUrl, turn)
      await asOwner(
        ownerUrl,
        'update coaching.turns set started_at = $2 where id = $1',
        [turnId, new Date(Date.now() - 11 * 60_000)]
      )
      const [settled] = await waitForRows(
        ownerUrl,
        turn,
        (rows) => rows[0]?.outcome !== null
      )
      return { running, settled }
    }

    const reviewed = await cutShort('user_review_stopped')
    const addedTo = await cutShort('user_addition_stopped')

    // At once, since each waits out a retry.
    const tries = await Promise.all([
      firstTryStopped('user_review_stopped', reviewed, 'review'),
      firstTryStopped('user_addition_stopped', addedTo, 'review-again'),
    ])

    for (const { running, settled } of tries) {
      expect(running).toEqual([
        { outcome: null, cost_micros: 0, held_micros: held },
      ])
      expect(settled).toMatchObject({ outcome: 'answered', held_micros: 0 })
      // What the first try may have cost stays counted against the Spend Cap.
      expect(settled?.cost_micros).toBeGreaterThan(held)
    }
  })

  it('asks the model nothing once the month’s spend is near the Spend Cap, and the Update says the cap stopped it', async () => {
    const user = 'user_reviewed_near_cap'
    const { athleteId, activityId } = await cutShort(user)
    await asOwner(
      ownerUrl,
      `insert into coaching.turns (id, athlete_id, conversation_id, question, outcome, cost_micros, asked_at, started_at)
       values ($1, $2, $3, 'Why?', 'answered', 8000000, $4, $4)`,
      [uuidv7(), athleteId, uuidv7(), new Date()]
    )

    await sendCommands(environment, clerk, user, [
      command('answerActivityQuestion', { activityId, answer: 'too-tired' }),
    ])
    const turns = await waitForRows(
      ownerUrl,
      reviewTurns(athleteId),
      (rows) => rows.length === 1 && rows[0]?.outcome !== null
    )
    const page = await update(user)

    expect(turns).toEqual([{ outcome: 'over cap', cost_micros: 0 }])
    expect(page.coachTurns).toContainEqual(
      expect.objectContaining({ activityId, outcome: 'over cap', answer: '' })
    )
  })

  it('keeps whether the Athlete read or dismissed it, for every phone', async () => {
    const user = 'user_reads_a_review'
    const read = uuidv7()
    const dismissed = uuidv7()

    const answers = await sendCommands(environment, clerk, user, [
      command('readWorkoutReview', { activityId: read }),
      command('dismissWorkoutReview', { activityId: dismissed }),
      command('dismissWorkoutReview', { activityId: read }),
    ])
    const page = await update(user)

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    expect(page.workoutReviews).toEqual(
      expect.arrayContaining([
        {
          activityId: read,
          readAt: expect.any(String),
          dismissedAt: expect.any(String),
        },
        {
          activityId: dismissed,
          readAt: null,
          dismissedAt: expect.any(String),
        },
      ])
    )
  })
})
