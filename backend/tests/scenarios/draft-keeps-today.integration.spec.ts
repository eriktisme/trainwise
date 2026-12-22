import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { TIME_ZONE_HEADER, UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  approveSeasonPlan,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import {
  type AthleteScope,
  connect,
  type Connection,
} from '@/domain/db/connection'
import { dayIn } from '@/domain/platform/time-zone'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import {
  command,
  daysFrom,
  longRunOn,
  planInputsSettled,
  seasonPlanVersionsOf,
  sendCommands,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals', 'console'],
    // Each test waits for one Draft, never a burst, so the delay would only add 2 s to each.
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      seasonPlanDraftDelaySeconds: '0',
    },
  })
  const database = await migratedDatabase(environment)
  worker = await connect(database.workerUrl)
  ownerUrl = database.ownerUrl
})

afterAll(async () => {
  await worker.close()
})

// The relay's hourly run, which sends what this file's own connection recorded.
const RELAY = '0 * * * *'

const as = async <T>(
  userId: string,
  work: (athlete: AthleteScope) => Promise<T>
): Promise<T> => {
  const done = await worker.asUser(userId, async (user) =>
    work(await signIn(user))
  )
  await runCron(environment, RELAY)
  return done
}

// Today's long run, done an hour ago for as long as it was planned.
const longRunDone = async (athlete: AthleteScope, today: string) => {
  const [day] = await workoutsPlannedBetween(athlete, today, today)
  const run = day?.workouts.find((each) => each.sport === 'running')
  if (run === undefined || run.seconds === null)
    throw new Error('No long run today.')
  const id = uuidv7()
  await recordActivities(athlete, [
    {
      id,
      sport: 'running',
      name: 'Long run',
      startedAt: new Date(Date.now() - 60 * 60 * 1000),
      startedOn: today,
      durationSeconds: run.seconds,
      distanceMeters: null,
      averageHeartRate: null,
      averagePower: null,
      trainingLoad: run.trainingLoad ?? 0,
    },
  ])
  return { activityId: id, workoutId: run.id }
}

// Sends, as an Update does, a zone where it is about noon, so today cannot end mid-test.
const atNoon = async (userId: string): Promise<string> => {
  const ahead = Math.min(14, Math.max(-12, 12 - new Date().getUTCHours()))
  // Etc/GMT names its offset with the sign reversed.
  const zone = `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`
  await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
      [TIME_ZONE_HEADER]: zone,
    },
  })
  return dayIn(new Date(), zone)
}

// Severe knee pain drafts the Season Plan again without running today.
const painDraftWaits = async (userId: string): Promise<string> => {
  await sendCommands(environment, clerk, userId, [
    command('reportPain', {
      id: uuidv7(),
      area: 'knee',
      severity: 'severe',
      changesMovement: false,
    }),
  ])
  await planInputsSettled(ownerUrl, userId, 1)
  return (await seasonPlanVersionsOf(ownerUrl, userId)).at(-1)?.id as string
}

const matchingSettled = (userId: string) =>
  waitForRows(
    ownerUrl,
    `select m.id from outbox.messages m
     join athletes.athletes a on a.id = m.athlete_id
     left join outbox.handled_messages h on h.message_id = m.id
     where a.user_id = '${userId}' and m.type = 'match activities' and h.message_id is null`,
    (rows) => rows.length === 0
  )

const workoutIdsOn = (userId: string, today: string) =>
  as(userId, async (athlete) =>
    (await workoutsPlannedBetween(athlete, today, today)).flatMap((day) =>
      day.workouts.map(({ id }) => id)
    )
  )

const keptOf = async (userId: string, today: string, activityId: string) => ({
  today: await workoutIdsOn(userId, today),
  match: await asOwner(
    ownerUrl,
    `select status, workout_id from training.activity_matches where activity_id = '${activityId}'`
  ),
})

// The Workout IDs each waiting Proposal changes, as the phone's next Update brings them.
const proposalsOf = async (userId: string) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return (UpdatePage.parse(await response.json()).proposals ?? []).map(
    ({ id, changes }) => ({ id, before: changes.map(({ before }) => before) })
  )
}

describe('approving a Draft on a day that has begun', () => {
  it("keeps today's Workout and the Activity matched to it", async () => {
    const userId = 'user_keeps_matched_today'
    const today = await atNoon(userId)
    const done = await as(userId, async (athlete) => {
      await longRunOn(athlete, today)
      return longRunDone(athlete, today)
    })
    await matchingSettled(userId)
    const draft = await painDraftWaits(userId)

    await sendCommands(environment, clerk, userId, [
      command('approveSeasonPlan', { id: draft }),
    ])
    await matchingSettled(userId)

    expect(await keptOf(userId, today, done.activityId)).toEqual({
      today: [done.workoutId],
      match: [{ status: 'matched', workout_id: done.workoutId }],
    })
    // Pain after the run eases only the days after it.
    const touched = (await proposalsOf(userId)).flatMap(({ before }) => before)
    expect(touched).not.toContain(done.workoutId)
  })

  it('keeps a Workout done today that was not yet matched, so matching still finds it', async () => {
    const userId = 'user_keeps_unmatched_today'
    const today = await atNoon(userId)
    await as(userId, (athlete) => longRunOn(athlete, today))
    const draft = await painDraftWaits(userId)

    // One transaction, so matching cannot run before the approval.
    const done = await as(userId, async (athlete) => {
      const recorded = await longRunDone(athlete, today)
      await approveSeasonPlan(athlete, { id: draft })
      return recorded
    })
    await matchingSettled(userId)

    expect(await keptOf(userId, today, done.activityId)).toEqual({
      today: [done.workoutId],
      match: [{ status: 'matched', workout_id: done.workoutId }],
    })
  })

  it('takes an unstarted run off today for time off from today, as soon as its Draft is approved', async () => {
    const userId = 'user_time_off_from_today'
    const today = await atNoon(userId)
    await as(userId, (athlete) => longRunOn(athlete, today))
    await sendCommands(environment, clerk, userId, [
      command('addInterruption', {
        id: uuidv7(),
        type: 'holiday',
        startsOn: today,
        endsOn: daysFrom(today, 6),
        restriction: null,
        easeBack: false,
        stillPossible: [],
      }),
    ])
    await planInputsSettled(ownerUrl, userId, 1)
    const draft = (await seasonPlanVersionsOf(ownerUrl, userId)).at(-1)?.id

    await sendCommands(environment, clerk, userId, [
      command('approveSeasonPlan', { id: draft ?? '' }),
    ])

    expect(await workoutIdsOn(userId, today)).toEqual([])
  })

  it('offers to take an unstarted run off today for pain, still once a Draft keeping today is approved', async () => {
    const userId = 'user_eases_today_for_pain'
    const today = await atNoon(userId)
    await as(userId, (athlete) => longRunOn(athlete, today))
    const [run] = await workoutIdsOn(userId, today)
    await sendCommands(environment, clerk, userId, [
      command('approveSeasonPlan', { id: await painDraftWaits(userId) }),
    ])

    const offered = (await proposalsOf(userId)).find(({ before }) =>
      before.includes(run ?? '')
    )
    await sendCommands(environment, clerk, userId, [
      command('approveProposal', { id: offered?.id ?? '' }),
    ])

    expect(run).toBeDefined()
    expect(await workoutIdsOn(userId, today)).toEqual([])
  })
})
