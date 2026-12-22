import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  type SeasonPlanVersion as PhoneVersion,
  TIME_ZONE_HEADER,
  UpdatePage,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { mirrorThresholds, signIn } from '@/domain/contexts/athletes'
import {
  draftSeasonPlan,
  keyedWorkoutsOf,
  workoutIdOf,
} from '@/domain/contexts/planning'
import {
  actForUser,
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import type { SeasonPlan, Step } from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { command, longRunOn, sendCommands } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const USER = 'user_keeps_today_targets'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let jobs: JobsConnection
let ownerUrl: string
let athleteId: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  worker = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
  ownerUrl = database.ownerUrl
  athleteId = await worker.asUser(
    USER,
    async (user) => (await signIn(user)).athleteId
  )
})

afterAll(async () => {
  await worker.close()
  await jobs.close()
})

// A running Threshold, in metres per second, as Intervals.icu holds it and the jobs Worker mirrors it.
const runningAt = (thresholdPace: number) =>
  jobs[actForUser](USER, (user) =>
    mirrorThresholds(
      user.forAthlete(athleteId),
      {
        restingHeartRate: 50,
        weightKilograms: null,
        sports: [
          {
            sport: 'running',
            thresholdPace,
            thresholdPower: null,
            thresholdHeartRate: 172,
            maxHeartRate: 190,
            paceZones: [77.5, 87.7, 94.3, 100, 103.4, 111.5, null].map(
              (upTo) => ({ name: null, upTo })
            ),
            powerZones: [],
            heartRateZones: [],
            setAt: null,
          },
        ],
      },
      new Date()
    )
  )

const update = async (zone?: string) =>
  UpdatePage.parse(
    await (
      await fetch(`${environment.services.api?.url}/v1/updates`, {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken(USER)}`,
          ...(zone === undefined ? {} : { [TIME_ZONE_HEADER]: zone }),
        },
      })
    ).json()
  )

// Sends, as an Update does, a zone where it is about noon, so today cannot end mid-test.
const atNoon = async (): Promise<string> => {
  const ahead = Math.min(14, Math.max(-12, 12 - new Date().getUTCHours()))
  // Etc/GMT names its offset with the sign reversed.
  const zone = `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`
  await update(zone)
  return dayIn(new Date(), zone)
}

// Each run's steps' bands as the phone reads them: a step's own place in `targets`, or else the first for its Sport and intensity.
const onThePhone = (version: PhoneVersion) =>
  new Map(
    version.phases
      .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
      .filter((workout) => workout.sport === 'running')
      .map((workout) => [
        workout.id,
        (workout.steps ?? []).map((at) => {
          const step = version.steps?.[at]
          const bands =
            step?.targets === undefined
              ? version.targets?.find(
                  (each) =>
                    each.sport === workout.sport &&
                    each.intensity === step?.intensity
                )
              : version.targets?.[step.targets]
          return bands?.pace
        }),
      ])
  )

// Each run's steps' bands as delivery to Intervals.icu builds the watch's steps, from the stored Version.
const toTheWatch = async (versionId: string) => {
  const [row] = await asOwner(
    ownerUrl,
    'select plan from planning.season_plan_versions where id = $1',
    [versionId]
  )
  return new Map(
    keyedWorkoutsOf(row?.plan as SeasonPlan).flatMap(({ key, workout }) => {
      if (workout.sport !== 'running') return []
      // A race has no steps on either.
      if (!('main' in workout)) return [[workoutIdOf(athleteId, key), []]]
      const { warmUp, main, coolDown } = workout
      const middle: Step[] =
        'repeats' in main
          ? [
              main.work,
              ...(main.recovery === null || main.repeats < 2
                ? []
                : [main.recovery]),
            ]
          : [main]
      return [
        [
          workoutIdOf(athleteId, key),
          [warmUp, ...middle, coolDown].flatMap((step) =>
            step === null ? [] : [step.targets.pace ?? undefined]
          ),
        ],
      ]
    })
  )
}

describe('approving a Draft on a day that has begun, after a new Threshold', () => {
  it("shows every run's steps on the phone with the paces the watch gets", async () => {
    const today = await atNoon()
    await runningAt(3.9)
    await worker.asUser(USER, async (user) =>
      longRunOn(await signIn(user), today)
    )
    // The Athlete approved a faster Threshold Proposal and changed it at Intervals.icu, which TrainWise mirrors.
    await runningAt(4.1)
    const draft = uuidv7()
    await worker.asUser(USER, async (user) =>
      draftSeasonPlan(await signIn(user), { id: draft, startsOn: today })
    )

    const answers = await sendCommands(environment, clerk, USER, [
      command('approveSeasonPlan', { id: draft }),
    ])

    expect(answers.map(({ status }) => status)).toEqual(['accepted'])
    // Approving on a begun day makes a Version of its own, the Draft with today kept.
    const current = (await update()).seasonPlans?.current as PhoneVersion
    const dates = current.phases.flatMap((phase) =>
      phase.weeks.flatMap((week) =>
        week.workouts
          .filter(({ sport }) => sport === 'running')
          .map(({ date }) => date)
      )
    )
    expect(dates).toContain(today)
    expect(dates.some((date) => date > today)).toBe(true)
    expect(onThePhone(current)).toEqual(await toTheWatch(current.id))
  })
})
