import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addInterruption,
  setAvailability,
  signIn,
} from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  chooseWorkoutOptionAt,
  currentSeasonPlanOf,
  draftSeasonPlan,
  workoutIdOf,
  workoutOptionsOf,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  AVAILABILITY,
  command,
  daysFrom,
  halfMarathon,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onEveryWeekday, onFixedWeekday } from '@/tests/weekdays'

const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const

const clerk = await localClerk()
let environment: TestEnvironment
let workerUrl: string
let worker: Connection

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  workerUrl = database.workerUrl
  worker = await connect(workerUrl)
})

afterAll(async () => {
  await worker.close()
})

const run = (day: string) => ({
  id: uuidv7(),
  sport: 'running' as const,
  name: 'Run',
  startedAt: new Date(`${day}T07:00:00Z`),
  durationSeconds: 3600,
  distanceMeters: null,
  averageHeartRate: null,
  averagePower: null,
  trainingLoad: 60,
})

const withSeasonPlan = (userId: string, connection = worker) =>
  connection.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    // Runs behind them, since a first run after none is held at its longest, and leaves nothing to swap.
    await recordActivities(athlete, [run(daysFrom(today(), -2))])
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
  })

const updateOf = async (userId: string) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
    },
  })
  return UpdatePage.parse(await response.json())
}

const planOf = (userId: string) =>
  worker.asUser(
    userId,
    async (user) => (await currentSeasonPlanOf(await signIn(user)))?.id ?? null
  )

describe('a Workout Option', () => {
  it('reaches the phone, and applied by hand, changes the plan at once with nothing to accept, until Undo puts it back', async () => {
    const userId = 'user_applies_option'
    await withSeasonPlan(userId)
    const first = await planOf(userId)
    const { workoutOptions = [] } = await updateOf(userId)
    const [chosen] = workoutOptions.flatMap(({ workoutId, options }) =>
      options
        .filter(({ kind, breaks }) => kind === 'swap' && breaks.length === 0)
        .map((option) => ({ workoutId, ...option }))
    )
    if (chosen === undefined) throw new Error('No swap is offered.')
    const changeId = uuidv7()

    const [applied] = await sendCommands(environment, clerk, userId, [
      command('applyWorkoutOption', {
        changeId,
        workoutId: chosen.workoutId,
        kind: 'swap',
        date: chosen.date,
        swapWith: chosen.swapWith,
      }),
    ])
    const swapped = await updateOf(userId)
    const [undone] = await sendCommands(environment, clerk, userId, [
      command('undoWorkoutChange', { id: uuidv7(), changeId }),
    ])

    expect([applied?.status, undone?.status]).toEqual(['accepted', 'accepted'])
    expect(swapped.proposals ?? []).toEqual([])
    const moved = swapped.seasonPlans?.current?.phases
      .flatMap(({ weeks }) => weeks)
      .flatMap(({ workouts }) => workouts)
      .find(({ id }) => id === chosen.workoutId)
    // It left its day, so its ID went with it, and the plan moved on twice.
    expect(moved).toBeUndefined()
    const last = await planOf(userId)
    expect(new Set([first, last]).size).toBe(2)
  })

  it('moves into time off the Athlete says they can train in, and accepted, takes that day out of it', async () => {
    const userId = 'user_trains_in_time_off'
    await withSeasonPlan(userId)
    // Every day free to train on, so a Workout has an empty day to move to.
    await worker.asUser(userId, async (user) =>
      setAvailability(await signIn(user), {
        ...AVAILABILITY,
        preferredDays: WEEKDAYS.map((day) => ({ day, times: ['morning'] })),
      })
    )
    // The Coach's options, each inside its Workout's Week.
    const [move] = await worker.asUser(userId, async (user) => {
      const athlete = await signIn(user)
      return (await workoutOptionsOf(athlete)).flatMap(({ key, options }) =>
        options
          .filter(
            ({ kind, violations }) => kind === 'move' && violations.length === 0
          )
          .map(({ workout }) => ({
            workoutId: workoutIdOf(athlete.athleteId, key),
            date: workout.date,
          }))
      )
    })
    if (move === undefined) throw new Error('No move is offered.')
    // Travel from the day the move lands on, as the Coach drafts it once the Athlete says they can train then.
    const travel = uuidv7()
    const proposalId = uuidv7()
    const drafted = await worker.asUser(userId, async (user) => {
      const athlete = await signIn(user)
      await addInterruption(athlete, {
        id: travel,
        type: 'travel',
        startsOn: move.date,
        endsOn: daysFrom(move.date, 1),
        restriction: null,
        easeBack: false,
      })
      return chooseWorkoutOptionAt(athlete, {
        proposalId,
        workoutId: move.workoutId,
        kind: 'move',
        date: move.date,
        swapWith: null,
        outOfInterruption: true,
      })
    })

    const [approved] = await sendCommands(environment, clerk, userId, [
      command('approveProposal', { id: proposalId }),
    ])

    expect(drafted).toEqual({ status: 'accepted' })
    expect(approved?.status).toBe('accepted')
    const { interruptions = [] } = await updateOf(userId)
    expect(
      interruptions.map(({ id, startsOn, endsOn }) => ({
        id,
        startsOn,
        endsOn,
      }))
    ).toEqual([
      {
        id: travel,
        startsOn: daysFrom(move.date, 1),
        endsOn: daysFrom(move.date, 1),
      },
    ])
  })

  it('is refused for a Workout the Athlete’s plan does not hold', async () => {
    await withSeasonPlan('user_chooses_unknown')

    const [answer] = await sendCommands(
      environment,
      clerk,
      'user_chooses_unknown',
      [
        command('applyWorkoutOption', {
          changeId: uuidv7(),
          workoutId: uuidv7(),
          kind: 'shorten',
          date: today(),
          swapWith: null,
        }),
      ]
    )

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'workout not found',
    })
  })

  it('reaches the phone with a swap that breaks no rule on every weekday, a Season Plan started on a Sunday included', async () => {
    await onEveryWeekday(async (days) => {
      const userId = `user_sees_options_in_${days}_days`
      // One connection each, since a connection holds one transaction at a time.
      const connection = await connect(workerUrl)
      try {
        await withSeasonPlan(userId, connection)
      } finally {
        await connection.close()
      }

      const { workoutOptions = [] } = await updateOf(userId)
      expect(
        workoutOptions.flatMap(({ options }) =>
          options.filter(
            ({ kind, breaks }) => kind === 'swap' && breaks.length === 0
          )
        )
      ).not.toEqual([])
    })
  })
})
