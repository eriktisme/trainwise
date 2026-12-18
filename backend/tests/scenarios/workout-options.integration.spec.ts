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
  draftSeasonPlan,
} from '@/domain/contexts/planning'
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
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

const withSeasonPlan = (userId: string) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
  })

const updateOf = async (userId: string) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return UpdatePage.parse(await response.json())
}

describe('a Workout Option', () => {
  it('reaches the phone, and chosen, drafts a Proposal that reaches it too', async () => {
    await withSeasonPlan('user_chooses_option')
    const { workoutOptions = [] } = await updateOf('user_chooses_option')
    const [chosen] = workoutOptions.flatMap(({ workoutId, options }) =>
      options
        .filter(({ breaks }) => breaks.length === 0)
        .map((option) => ({ workoutId, ...option }))
    )
    if (chosen === undefined) throw new Error('No Workout Option is offered.')
    const proposalId = uuidv7()

    const [answer] = await sendCommands(
      environment,
      clerk,
      'user_chooses_option',
      [
        command('chooseWorkoutOption', {
          proposalId,
          workoutId: chosen.workoutId,
          kind: chosen.kind as 'move' | 'swap' | 'shorten' | 'ease',
          date: chosen.date,
          swapWith: chosen.swapWith,
        }),
      ]
    )

    expect(answer?.status).toBe('accepted')
    const { proposals = [] } = await updateOf('user_chooses_option')
    // A swap changes the Workout it trades days with too.
    const changed = [chosen.workoutId, chosen.swapWith ?? []].flat()
    expect(
      proposals.map(({ id, changes }) => ({
        id,
        changed: new Set(changes.map(({ before }) => before)),
      }))
    ).toEqual([{ id: proposalId, changed: new Set(changed) }])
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
    const { workoutOptions = [] } = await updateOf(userId)
    const [move] = workoutOptions.flatMap(({ workoutId, options }) =>
      options
        .filter(({ kind, breaks }) => kind === 'move' && breaks.length === 0)
        .map((option) => ({ workoutId, ...option }))
    )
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
        command('chooseWorkoutOption', {
          proposalId: uuidv7(),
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
})
