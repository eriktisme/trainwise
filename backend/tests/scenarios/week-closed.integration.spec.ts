import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addSyntheticAthlete,
  athletesCommands,
  setAvailability,
  signIn,
} from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  closeWeeks,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import {
  type AthleteScope,
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import type { QueuedMessage } from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { FAKE_POSTHOG_PROJECT_KEY } from '@/tests/fake-intervals/posthog'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  daysFrom,
  halfMarathon,
  inDays,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

import { deliverWeekClosed } from '../../workers/jobs/src/week-closed'

let environment: TestEnvironment
let worker: Connection
let jobs: JobsConnection
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'console'],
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

const fakeUrl = (): string => {
  const url = environment.services.intervals?.url
  if (url === undefined) throw new Error('The fake PostHog is not running.')
  return url
}

const asAthlete = <T>(
  userId: string,
  work: (athlete: AthleteScope) => Promise<T>
) => worker.asUser(userId, async (user) => work(await signIn(user)))

// The Monday after this Week, and the one `weeks` after that.
const mondayIn = (weeks: number): string =>
  daysFrom(
    today(),
    7 - ((new Date(`${today()}T00:00:00Z`).getUTCDay() + 6) % 7) + 7 * weeks
  )

// Late enough that the Week of `monday` has closed everywhere, as matching finds it.
const afterWeek = (monday: string) =>
  new Date(`${daysFrom(monday, 8)}T00:00:00Z`)

// An approved Season Plan from today, and whether the Athlete let TrainWise learn how they use the app.
const planned = async (
  userId: string,
  allowed: boolean,
  synthetic = false
): Promise<void> => {
  if (synthetic) await worker.asUser(userId, addSyntheticAthlete)
  await asAthlete(userId, async (athlete) => {
    await athletesCommands.answerConsent(
      athlete,
      { consent: 'app use', agreed: allowed, wording: 1 },
      { id: uuidv7(), createdAt: new Date() }
    )
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(
      athlete,
      { ...halfMarathon(), date: inDays(120) },
      { id: uuidv7(), createdAt: new Date() }
    )
    const plan = uuidv7()
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
  })
}

// Delivers every `week closed` message the Athlete has, twice each, as a queue may.
const deliverTwice = async (userId: string) => {
  const messages = (await asOwner(
    ownerUrl,
    `select m.id, m.type, m.athlete_id as "athleteId", m.payload from outbox.messages m
     join athletes.athletes a on a.id = m.athlete_id
     where a.user_id = $1 and m.type = 'week closed' order by m.payload->>'weekOf'`,
    [userId]
  )) as QueuedMessage[]
  const settings = {
    apiUrl: '',
    projectId: '',
    personalApiKey: '',
    captureUrl: fakeUrl(),
    projectKey: FAKE_POSTHOG_PROJECT_KEY,
  }
  const outcomes: string[] = []
  for (const message of [...messages, ...messages])
    outcomes.push((await deliverWeekClosed(jobs, settings, message)).outcome)
  return outcomes
}

const sentTo = async (userId: string) => {
  const { captured } = (await (
    await fetch(`${fakeUrl()}/_fake/posthog/events`)
  ).json()) as { captured: { distinct_id: string }[] }
  return captured.filter(({ distinct_id }) => distinct_id === userId)
}

describe('a Week closing', () => {
  it('sends PostHog one week_closed with only whether it was kept, and nothing for the history judged first', async () => {
    const user = 'user_week_closed'
    await planned(user, true)
    await asAthlete(user, async (athlete) => {
      // The first time judges every Week since the plan began, and only the last of them just ended.
      await closeWeeks(athlete, afterWeek(mondayIn(2)))
      await recordActivities(athlete, [
        {
          id: uuidv7(),
          sport: 'running',
          name: 'Long run',
          startedAt: new Date(`${daysFrom(mondayIn(3), 1)}T07:00:00Z`),
          durationSeconds: 36_000,
          distanceMeters: 100_000,
          averageHeartRate: null,
          averagePower: null,
          trainingLoad: 5000,
        },
      ])
      await closeWeeks(athlete, afterWeek(mondayIn(3)))
    })

    const outcomes = await deliverTwice(user)
    const sent = await sentTo(user)

    expect(outcomes).toEqual(['sent', 'sent', 'already sent', 'already sent'])
    expect(sent).toEqual([
      expect.objectContaining({
        event: 'week_closed',
        properties: { kept: false, $geoip_disable: true },
      }),
      expect.objectContaining({
        event: 'week_closed',
        properties: { kept: true, $geoip_disable: true },
      }),
    ])
  })

  it('sends nothing for an Athlete who denied tracking, or a Synthetic Athlete', async () => {
    await planned('user_week_closed_denied', false)
    await planned('user_week_closed_synthetic', true, true)
    for (const user of [
      'user_week_closed_denied',
      'user_week_closed_synthetic',
    ])
      await asAthlete(user, (athlete) =>
        closeWeeks(athlete, afterWeek(mondayIn(0)))
      )

    const outcomes = [
      ...(await deliverTwice('user_week_closed_denied')),
      ...(await deliverTwice('user_week_closed_synthetic')),
    ]

    expect(outcomes).toEqual(Array(4).fill('not sent'))
    expect(await sentTo('user_week_closed_denied')).toEqual([])
    expect(await sentTo('user_week_closed_synthetic')).toEqual([])
  })
})
