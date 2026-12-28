import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  keepTimeZone,
  setAvailability,
  signIn,
} from '@/domain/contexts/athletes'
import {
  insightsOf,
  noticeInsights,
  raceRecapsOf,
} from '@/domain/contexts/coaching'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
  planningCommands,
  proposalsOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import {
  type AthleteScope,
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { type QueuedMessage, recordMessage } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  daysFrom,
  halfMarathon,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'
import { NO_LAUNCH } from '@/tests/launch'

import { deliverUpdateForecasts } from '../../workers/jobs/src/forecasts'
import { racesForPhone } from '../../workers/api/src/races'
import { deliverMatchActivities } from '../../workers/jobs/src/matching'

let worker: Connection
let jobs: JobsConnection
let ownerUrl: string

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

// A marathon today, run in 5:00 against a minimum of 4:30: easy for 20 days after it.
const RACE_SECONDS = 18_000
const marathon = () => ({
  ...halfMarathon(),
  name: 'Marathon',
  date: today(),
  distanceMeters: 42_195,
  minimumTarget: { kind: 'time' as const, seconds: 16_200 },
})

/*
 * A real Athlete with four weeks of running, an approved Season Plan
 * holding a marathon today and any later Goal Events, who runs it; the
 * jobs Worker then matches it and works the Forecasts out, as it does once
 * the watch syncs.
 */
const raced = async (
  userId: string,
  later: readonly Parameters<typeof addGoalEvent>[1][] = []
) => {
  const message = await worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    // In UTC, so the Athlete's today is the test's.
    await keepTimeZone(athlete, 'UTC')
    await setAvailability(athlete, AVAILABILITY)
    await recordActivities(
      athlete,
      Array.from({ length: 28 }, (_, i) => run(daysFrom(today(), -1 - i), 2400))
    )
    for (const goalEvent of [marathon(), ...later])
      await addGoalEvent(athlete, goalEvent, {
        id: uuidv7(),
        createdAt: new Date(),
      })
    const plan = uuidv7()
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    await recordActivities(athlete, [run(today(), RACE_SECONDS, 42_195)])
    const matching = {
      id: uuidv7(),
      type: 'match activities' as const,
      athleteId: athlete.athleteId,
      payload: { from: today(), until: today() },
    }
    await recordMessage(athlete, matching)
    return matching
  })
  await deliverMatchActivities(jobs, message, NO_LAUNCH)
  const [forecasts] = await asOwner(
    ownerUrl,
    `select id, type, athlete_id as "athleteId", payload from outbox.messages
     where athlete_id = $1 and type = 'update forecasts' order by created_at desc, id desc limit 1`,
    [message.athleteId]
  )
  return deliverUpdateForecasts(jobs, forecasts as QueuedMessage, NO_LAUNCH)
}

// At 5:00/km unless told, so every run is an effort the Forecast reads.
const run = (
  day: string,
  durationSeconds: number,
  distanceMeters = Math.round(durationSeconds / 0.3)
) => ({
  id: uuidv7(),
  sport: 'running' as const,
  name: 'Run',
  startedAt: new Date(`${day}T07:00:00Z`),
  durationSeconds,
  distanceMeters,
  averageHeartRate: null,
  averagePower: null,
  trainingLoad: Math.round(durationSeconds / 80),
})

// What the Athlete's phone holds after an Update on that day, by kind.
const insightsOn = (userId: string, day: string) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await noticeInsights(
      athlete,
      {
        forecasts: [],
        proposals: (await proposalsOf(athlete)).map(({ proposal }) => proposal),
        thresholdProposals: [],
        plan: null,
      },
      new Date(`${day}T12:00:00Z`)
    )
    return insightsOf(athlete)
  })

const asAthlete = <T>(
  userId: string,
  work: (athlete: AthleteScope) => Promise<T>
) => worker.asUser(userId, async (user) => work(await signIn(user)))

describe('after a race', () => {
  it('recaps it, offers recovery the same day that accepting plans, and asks what is next once it ends', async () => {
    const forecasts = await raced('user_race_recap')

    const proposals = await asAthlete('user_race_recap', proposalsOf)
    const recovery = proposals.find(({ proposal }) =>
      proposal.reasons.some(({ code }) => code === 'race-recovery')
    )
    const [recap] = await insightsOn('user_race_recap', today())

    expect(forecasts.outcome).toMatch(/1 recovery offered$/)
    expect(recap).toMatchObject({
      kind: 'race-recap',
      reason: { params: { resultSeconds: RACE_SECONDS, minimum: 'missed' } },
      suggests: { kind: 'proposal', id: recovery?.proposal.id },
    })
    expect(recap?.reason.params.likelySeconds).toBeGreaterThan(0)

    const answer = await asAthlete('user_race_recap', (athlete) =>
      planningCommands.approveProposal(athlete, {
        id: recovery?.proposal.id ?? '',
      })
    )
    const planned = await asAthlete('user_race_recap', (athlete) =>
      workoutsPlannedBetween(
        athlete,
        daysFrom(today(), 1),
        daysFrom(today(), 10)
      )
    )

    expect(answer.status).toBe('accepted')
    // No running in the ten days after, the plan's own seven and three more for a slow race.
    expect(
      planned
        .flatMap(({ workouts }) => workouts)
        .filter(({ sport }) => sport === 'running')
    ).toEqual([])
    expect(
      (await insightsOn('user_race_recap', daysFrom(today(), 20))).map(
        ({ kind }) => kind
      )
    ).toEqual([])
    expect(
      (await insightsOn('user_race_recap', daysFrom(today(), 21))).map(
        ({ kind }) => kind
      )
    ).toEqual(['next-goal-event'])
    // The recap has passed by then, and the race still reaches the phone.
    expect(
      racesForPhone(
        await asAthlete('user_race_recap', (athlete) =>
          raceRecapsOf(athlete, new Date(`${daysFrom(today(), 21)}T12:00:00Z`))
        )
      )
    ).toEqual([
      {
        goalEventId: recap?.reason.params.goalEvent,
        resultSeconds: RACE_SECONDS,
        forecast: {
          fastestSeconds: recap?.reason.params.fastestSeconds,
          likelySeconds: recap?.reason.params.likelySeconds,
          slowestSeconds: recap?.reason.params.slowestSeconds,
        },
      },
    ])
  })

  it('asks nothing once recovery ends while another Goal Event is still ahead', async () => {
    const ride = {
      ...halfMarathon(),
      name: 'Long ride',
      sport: 'cycling' as const,
      date: daysFrom(today(), 21),
      distanceMeters: 200_000,
    }

    await raced('user_race_then_ride', [ride])

    expect(
      (await insightsOn('user_race_then_ride', today())).map(({ kind }) => kind)
    ).toEqual(['race-recap'])
    expect(
      await insightsOn('user_race_then_ride', daysFrom(today(), 21))
    ).toEqual([])
  })
})
