import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  mirrorThresholds,
  signIn,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import {
  currentSeasonPlanOf,
  redraftSeasonPlan,
  seasonPlansOf,
  thresholdProposalsOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { matchActivities, recordActivities } from '@/domain/contexts/training'
import {
  actForUser,
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase, withSeedConnections } from '@/tests/database'
import { command, daysFrom, sendCommands } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

// Their ride Threshold of 240 W was set 75 days ago, and their rides since show no move.
const USER = 'user_tests_threshold'
// A novice runner, whose threshold is 2.899 m/s at 176 beats a minute.
const RUNNER = 'user_tests_threshold_run'
// Rides with power too, but the test leaves them no threshold power at Intervals.icu.
const NEW_TO_POWER = 'user_tests_first_threshold'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let jobs: JobsConnection

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  await withSeedConnections(database, async (connections) => {
    const season = { seed: 'threshold-test', endsOn: new Date() }
    await seedSyntheticAthletes(
      connections,
      syntheticUsers(`time-crunched=${USER},novice=${RUNNER}`),
      season
    )
    // Only this Athlete's season has a hard ride within two weeks, so another User lives it too.
    await seedSyntheticAthletes(
      connections,
      syntheticUsers(`time-crunched=${NEW_TO_POWER},novice=${RUNNER}`),
      season
    )
  })
  worker = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
})

afterAll(async () => {
  await worker.close()
  await jobs.close()
})

const update = async (userId = USER) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return UpdatePage.parse(await response.json())
}

// Mirrors the Athlete's Thresholds as they are, but for their threshold power, as the jobs Worker does once Intervals.icu holds it.
const setRidePower = async (thresholdPower: number | null) => {
  const { athleteId, held } = await worker.asUser(
    NEW_TO_POWER,
    async (user) => {
      const athlete = await signIn(user)
      return {
        athleteId: athlete.athleteId,
        held: await thresholdsOf(athlete),
      }
    }
  )
  if (held === undefined) throw new Error('No Thresholds were seeded.')
  await jobs[actForUser](NEW_TO_POWER, (user) =>
    mirrorThresholds(
      user.forAthlete(athleteId),
      {
        ...held,
        sports: held.sports.map((each) =>
          each.sport === 'cycling' ? { ...each, thresholdPower } : each
        ),
      },
      new Date()
    )
  )
}

// A warm-up, the test's work at the speed and heart rate given, and a cool-down, as Intervals.icu tells them apart.
const part = (
  kind: 'work' | 'recovery',
  minutes: number,
  metersPerSecond: number,
  averageHeartRate: number,
  averagePower: number | null = null
) => ({
  kind,
  seconds: minutes * 60,
  distanceMeters: minutes * 60 * metersPerSecond,
  averageHeartRate,
  averagePower,
  trainingLoad: minutes,
})

// Records the test as done and matched, and the Threshold Proposals the next day.
const doTest = (
  userId: string,
  sport: 'running' | 'cycling',
  date: string,
  intervals: ReturnType<typeof part>[],
  best20MinutePower: number | null
) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await recordActivities(athlete, [
      {
        id: uuidv7(),
        sport,
        name: 'Threshold test',
        startedAt: new Date(`${date}T07:00:00Z`),
        durationSeconds: intervals.reduce((sum, each) => sum + each.seconds, 0),
        distanceMeters: intervals.reduce(
          (sum, each) => sum + each.distanceMeters,
          0
        ),
        averageHeartRate: 160,
        averagePower: best20MinutePower,
        trainingLoad: 90,
        best20MinutePower,
        intervals,
      },
    ])
    await matchActivities(
      athlete,
      (from, until) => workoutsPlannedBetween(athlete, from, until),
      'UTC',
      { from: date, until: date }
    )
    return (
      await thresholdProposalsOf(
        athlete,
        {
          thresholds: await thresholdsOf(athlete),
          currentPlan: (await currentSeasonPlanOf(athlete))?.plan ?? null,
        },
        new Date(`${daysFrom(date, 1)}T12:00:00Z`)
      )
    ).map(({ measure, likely, confidence }) =>
      [measure, likely, confidence].join(' ')
    )
  })

describe('a Threshold Test', () => {
  it('is offered in place of a hard ride once the Threshold is stale, and a matched test at 300 W proposes 285 W', async () => {
    const page = await update()
    const proposal = page.proposals?.find(({ reasons }) =>
      reasons.some(({ code }) => code === 'threshold-test')
    )
    const after = proposal?.changes[0]?.after
    if (proposal === undefined || after == null || after.kind === 'goal-event')
      throw new Error('No ride Threshold Test was offered.')

    expect(after.template).toBe('threshold-test-ride')
    expect(
      page.insights?.find(({ kind }) => kind === 'threshold-test')?.suggests?.id
    ).toBe(proposal.id)

    await sendCommands(environment, clerk, USER, [
      command('approveProposal', { id: proposal.id }),
    ])
    // Its ride threshold heart rate is 165, and the effort held 162.
    const proposed = await doTest(
      USER,
      'cycling',
      after.date,
      [
        part('recovery', 15, 8, 130, 160),
        part('work', 20, 10, 162, 300),
        part('recovery', 10, 8, 135, 150),
      ],
      300
    )

    expect(proposed).toEqual(['power 285 high'])
  })

  it('gives an Athlete with power but no threshold power a first one, and rides in watts once it is set', async () => {
    await setRidePower(null)
    const page = await update(NEW_TO_POWER)
    const proposal = page.proposals?.find(({ reasons }) =>
      reasons.some(({ params }) => params.held === 'none')
    )
    const date = proposal?.changes[0]?.after?.date
    if (proposal === undefined || date === undefined)
      throw new Error('No first ride Threshold Test was offered.')
    await sendCommands(environment, clerk, NEW_TO_POWER, [
      command('approveProposal', { id: proposal.id }),
    ])

    const proposed = await doTest(
      NEW_TO_POWER,
      'cycling',
      date,
      [
        part('recovery', 15, 8, 130, 160),
        part('work', 20, 10, 162, 300),
        part('recovery', 10, 8, 135, 150),
      ],
      300
    )
    await setRidePower(285)
    const drafted = await worker.asUser(NEW_TO_POWER, async (user) => {
      const athlete = await signIn(user)
      await redraftSeasonPlan(athlete, { id: uuidv7() })
      return (await seasonPlansOf(athlete)).draft
    })

    expect(proposed).toEqual(['power 285 high'])
    const rides = drafted?.plan.phases
      .flatMap(({ weeks }) => weeks)
      .flatMap(({ workouts }) => workouts)
      .filter(({ kind, sport }) => kind === 'easy' && sport === 'cycling')
    expect(rides?.length).toBeGreaterThan(0)
    expect(
      rides?.every(
        (ride) =>
          'main' in ride &&
          'targets' in ride.main &&
          ride.main.targets.power !== null
      )
    ).toBe(true)
  })

  it("reads a run test's last 20 minutes as the threshold pace and heart rate", async () => {
    // Drafted and approved between Updates, since an Update withdraws a test of a Threshold that is not stale.
    const id = uuidv7()
    await sendCommands(environment, clerk, RUNNER, [
      command('draftTestProposal', { id, thresholdTest: true }),
      command('approveProposal', { id }),
    ])
    const week = await worker.asUser(RUNNER, async (user) =>
      (await currentSeasonPlanOf(await signIn(user)))?.plan.phases
        .flatMap(({ weeks }) => weeks)
        .find(({ workouts }) =>
          workouts.some(
            (workout) =>
              workout.kind === 'hard' &&
              workout.template === 'threshold-test-run'
          )
        )
    )
    const date = week?.workouts.find(
      (workout) =>
        workout.kind === 'hard' && workout.template === 'threshold-test-run'
    )?.date
    if (week === undefined || date === undefined)
      throw new Error('No run Threshold Test was planned.')
    // Its Week, planned up to the novice's 3.5 hours, made room for the longer test.
    expect(week.minutes).toBeLessThanOrEqual(3.5 * 60)

    // The first 10 minutes, slower, do not count.
    const proposed = await doTest(
      RUNNER,
      'running',
      date,
      [
        part('recovery', 15, 2.5, 140),
        part('work', 10, 2.9, 175),
        part('work', 10, 3.1, 181),
        part('work', 10, 3.1, 183),
        part('recovery', 10, 2.4, 150),
      ],
      null
    )

    expect(proposed).toEqual(['pace 3.1 high', 'heart rate 182 high'])
  })
})
