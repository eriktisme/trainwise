import type { TestEnvironment } from '@evandam93/dev-env'
import {
  type Command,
  CommandAnswers,
  type CommandAnswer,
  type CommandName,
  type CommandPayload,
} from '@repo/contracts'
import type { QueryResultRow } from 'pg'
import { v7 as uuidv7 } from 'uuid'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import {
  recordActivities,
  recordActivitiesFrom,
} from '@/domain/contexts/training'
import { recordWellnessFrom } from '@/domain/contexts/wellness'
import { type AthleteScope, connect } from '@/domain/db/connection'
import type { PlanInput } from '@/domain/engine'
import type { localClerk } from '@/tests/clerk'
import { asOwner, waitForRows } from '@/tests/jobs'

type Clerk = Awaited<ReturnType<typeof localClerk>>

export const command = <N extends CommandName>(
  name: N,
  payload: CommandPayload<N>
): Command => ({
  id: uuidv7(),
  name,
  payload,
  createdAt: new Date().toISOString(),
})

/** Sends Commands as the app does, through POST /v1/commands, and answers what the API answered. */
export const sendCommands = async (
  environment: TestEnvironment,
  clerk: Clerk,
  userId: string,
  commands: readonly Command[],
  /** Another phone than the Athlete's one, by its sign-in, and its clock as it sends. */
  from: { readonly sessionId?: string; readonly sentAt?: string } = {}
): Promise<CommandAnswer[]> => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  const response = await fetch(`${url}/v1/commands`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId, from)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ commands, sentAt: from.sentAt }),
  })
  if (response.status !== 200)
    throw new Error(`POST /v1/commands answered ${response.status}.`)
  return CommandAnswers.parse(await response.json()).answers
}

export const today = (): string => new Date().toISOString().slice(0, 10)

export const inDays = (days: number): string =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

export const AVAILABILITY = {
  hoursPerWeek: 6,
  preferredDays: [
    { day: 'tuesday' as const, times: ['evening' as const] },
    { day: 'thursday' as const, times: ['evening' as const] },
    { day: 'sunday' as const, times: ['morning' as const] },
  ],
  doubleDays: [],
  gymAccess: false,
}

/** A half marathon four months from now, so a Season Plan has Workouts to plan. */
export const halfMarathon = () => ({
  id: uuidv7(),
  name: 'Autumn half marathon',
  date: inDays(120),
  sport: 'running' as const,
  distanceMeters: 21_097,
  priority: 'A' as const,
  minimumTarget: { kind: 'finish' as const },
  stretchTarget: null,
})

/** Busy time off from a week from now until the given day. */
export const busyTimeOff = (id: string, endsInDays: number) => ({
  id,
  type: 'busy' as const,
  startsOn: inDays(7),
  endsOn: inDays(endsInDays),
  restriction: null,
})

/** Waits until the jobs Worker has handled every change the Athlete announced, so no Draft is still to come. */
export const planInputsSettled = (
  ownerUrl: string,
  userId: string,
  changes: number
): Promise<QueryResultRow[]> =>
  waitForRows(
    ownerUrl,
    `select h.message_id from outbox.handled_messages h
     join outbox.messages m on m.id = h.message_id
     join athletes.athletes a on a.id = m.athlete_id
     where a.user_id = '${userId}' and m.type = 'season plan inputs changed'`,
    (rows) => rows.length === changes
  )

/** The Athlete's Season Plan Versions, oldest first. */
export const seasonPlanVersionsOf = (
  ownerUrl: string,
  userId: string
): Promise<QueryResultRow[]> =>
  asOwner(
    ownerUrl,
    `select v.id, v.based_on_id, v.engine_input, v.plan from planning.season_plan_versions v
     join athletes.athletes a on a.id = v.athlete_id
     where a.user_id = $1 order by v.drafted_at`,
    [userId]
  )

/** The Version the Athlete approved last, or undefined. */
export const currentVersionOf = async (
  ownerUrl: string,
  userId: string
): Promise<unknown> => {
  const [row] = await asOwner(
    ownerUrl,
    `select p.version_id from planning.season_plan_approvals p
     join athletes.athletes a on a.id = p.athlete_id
     where a.user_id = $1 order by p.approved_at desc limit 1`,
    [userId]
  )
  return row?.version_id
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The day this many days from `day`, as YYYY-MM-DD. */
export const daysFrom = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const

// The weekday this many days after `day`.
const weekdayOf = (day: string, later: number) =>
  WEEKDAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() + later) % 7] ?? 'monday'

/**
 * An approved Season Plan starting on `day` whose only training day is
 * that weekday, after four weeks of running, so `day` holds its long run.
 * The runs are hard enough that a first Week of one day, as on a Sunday,
 * still has room for one: the engine scales that Week to the days it has.
 */
export const longRunOn = async (
  athlete: AthleteScope,
  day: string
): Promise<void> => {
  await setAvailability(athlete, {
    hoursPerWeek: 6,
    preferredDays: [
      {
        day: weekdayOf(day, 0),
        times: ['morning', 'evening'],
      },
    ],
    doubleDays: [],
    gymAccess: false,
  })
  await recordActivities(
    athlete,
    Array.from({ length: 28 }, (_, i) => ({
      id: uuidv7(),
      sport: 'running' as const,
      name: 'Run',
      startedAt: new Date(`${daysFrom(day, -1 - i)}T07:00:00Z`),
      durationSeconds: 2400,
      distanceMeters: null,
      averageHeartRate: null,
      averagePower: null,
      trainingLoad: 60,
    }))
  )
  const plan = uuidv7()
  await addGoalEvent(
    athlete,
    { ...halfMarathon(), date: daysFrom(day, 120) },
    { id: uuidv7(), createdAt: new Date() }
  )
  await draftSeasonPlan(athlete, { id: plan, startsOn: day })
  await approveSeasonPlan(athlete, { id: plan })
}

/**
 * An approved Season Plan from `day`, with four weeks of running and `day`
 * and every second day after it to train on, so `day` holds a hard or long
 * run, and three weeks of steady mornings before one with a resting heart
 * rate far above usual, which Readiness says to go easier on. The runs are
 * hard enough that a first Week of one day, as on a Sunday, still holds one.
 */
export const goEasierOn = async (
  athlete: AthleteScope,
  day: string
): Promise<void> => {
  await setAvailability(athlete, {
    hoursPerWeek: 6,
    preferredDays: [0, 2, 4].map((later) => ({
      day: weekdayOf(day, later),
      times: ['morning' as const],
    })),
    doubleDays: [],
    gymAccess: false,
  })
  await addGoalEvent(athlete, halfMarathon(), {
    id: uuidv7(),
    createdAt: new Date(),
  })
  await recordActivities(
    athlete,
    Array.from({ length: 14 }, (_, i) => ({
      id: uuidv7(),
      sport: 'running' as const,
      name: 'Run',
      startedAt: new Date(`${daysFrom(day, -2 * (i + 1))}T07:00:00Z`),
      durationSeconds: 3600,
      distanceMeters: 11_000,
      averageHeartRate: 145,
      averagePower: null,
      trainingLoad: 120,
    }))
  )
  await recordWellnessFrom(
    athlete,
    { provider: 'intervals', account: 'i100001' },
    { window: { oldest: daysFrom(day, -21), newest: day }, at: new Date() },
    Array.from({ length: 22 }, (_, i) => ({
      day: daysFrom(day, i - 21),
      measures: {
        'sleep duration': 26_000 + (i % 4) * 600,
        'resting heart rate': i === 21 ? 62 : 48 + (i % 3),
        'hrv rmssd': 60 + (i % 5),
      },
    }))
  )
  const plan = uuidv7()
  await draftSeasonPlan(athlete, { id: plan, startsOn: day })
  await approveSeasonPlan(athlete, { id: plan })
}

/** Imports, as a Provider does, yesterday's runs, one of them west of UTC, and one east of UTC on today where the Athlete was, which is never history. */
export const importLateRuns = async (workerUrl: string, userId: string) => {
  const connection = await connect(workerUrl)
  try {
    await connection.asUser(userId, async (user) =>
      recordActivitiesFrom(
        await signIn(user),
        { provider: 'intervals.icu', account: 'i100001' },
        [
          {
            providerActivityId: 'i1',
            sport: 'running',
            name: 'Easy run',
            startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
            durationSeconds: 2700,
            distanceMeters: 8000,
            averageHeartRate: 140,
            averagePower: null,
            trainingLoad: 40,
          },
          // A morning run east of UTC, on today where the Athlete was, so never history.
          {
            providerActivityId: 'i2',
            sport: 'running',
            name: 'Morning run',
            startedAt: new Date(
              Date.parse(`${today()}T00:00:00Z`) - 60 * 60 * 1000
            ),
            startedOn: today(),
            durationSeconds: 1800,
            distanceMeters: 5000,
            averageHeartRate: 135,
            averagePower: null,
            trainingLoad: 55,
          },
          // An evening run west of UTC, on yesterday where the Athlete was, though today in UTC.
          {
            providerActivityId: 'i3',
            sport: 'running',
            name: 'Evening run',
            startedAt: new Date(
              Date.parse(`${today()}T00:00:00Z`) + 2 * 60 * 60 * 1000
            ),
            startedOn: daysFrom(today(), -1),
            durationSeconds: 1800,
            distanceMeters: 5000,
            averageHeartRate: 135,
            averagePower: null,
            trainingLoad: 25,
          },
        ]
      )
    )
  } finally {
    await connection.close()
  }
}

/** The load of the Activities each Version's history holds, oldest Version first. */
export const historyLoads = async (ownerUrl: string, userId: string) =>
  (await seasonPlanVersionsOf(ownerUrl, userId)).map(({ engine_input }) =>
    (engine_input as PlanInput).recentActivities.map(
      ({ trainingLoad }) => trainingLoad
    )
  )
