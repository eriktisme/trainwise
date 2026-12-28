import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import {
  connect,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import {
  messageIdFor,
  type MessageType,
  type QueuedMessage,
} from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { AVAILABILITY, halfMarathon, today } from '@/tests/season-plans'
import { NO_LAUNCH } from '@/tests/launch'

import { askForCatchUps } from '../../workers/jobs/src/activities'
import { deliverUpdateForecasts } from '../../workers/jobs/src/forecasts'
import { askForHevyReads } from '../../workers/jobs/src/hevy'
import { deliverMatchActivities } from '../../workers/jobs/src/matching'
import { askForThresholds } from '../../workers/jobs/src/thresholds'
import { askForWellnessCatchUps } from '../../workers/jobs/src/wellness'
import { askForDeliveries } from '../../workers/jobs/src/workouts'

// Run here as the jobs Worker would, so a test can deliver a message or run a nightly step twice.
let ownerUrl: string
let worker: Connection
let jobs: JobsConnection
let athleteId: string

// An Athlete with an approved Season Plan and a Goal Event, connected to Intervals.icu and Hevy.
beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
  jobs = await connect(database.jobsUrl, { login: 'jobs' })
  athleteId = await worker.asUser('user_asked_twice', async (user) => {
    const athlete = await signIn(user)
    const id = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id, startsOn: today() })
    await approveSeasonPlan(athlete, { id })
    return athlete.athleteId
  })
  for (const provider of ['intervals.icu', 'hevy'])
    await asOwner(
      ownerUrl,
      `insert into providers.connections
         (athlete_id, provider, provider_athlete_id, scope, sealed_access_token, connected_at)
       values ($1, $2, 'i1', '', 'sealed', now())`,
      [athleteId, provider]
    )
})

afterAll(async () => {
  await worker.close()
  await jobs.close()
})

const messageOf = (
  type: MessageType,
  athlete: string = athleteId
): QueuedMessage => ({ id: uuidv7(), type, athleteId: athlete, payload: {} })

const recorded = (type: MessageType) =>
  asOwner(
    ownerUrl,
    'select id from outbox.messages where type = $1 and athlete_id = $2',
    [type, athleteId]
  )

const forecasts = () =>
  asOwner(ownerUrl, 'select 1 from planning.forecasts where athlete_id = $1', [
    athleteId,
  ])

describe('a message delivered twice', () => {
  it('matches once, and asks for the Forecasts once', async () => {
    const message = messageOf('match activities')
    const before = (await recorded('update forecasts')).length

    const first = await deliverMatchActivities(jobs, message, NO_LAUNCH)
    const second = await deliverMatchActivities(jobs, message, NO_LAUNCH)

    expect(first).toEqual({
      delivered: 'handled',
      outcome: '0 changed, 0 missed, 0 Weeks closed',
    })
    expect(second).toEqual({
      delivered: 'duplicate',
      outcome: 'already handled',
    })
    expect(await recorded('update forecasts')).toHaveLength(before + 1)
  })

  it('works the Forecasts out once', async () => {
    const message = messageOf('update forecasts')

    const first = await deliverUpdateForecasts(jobs, message, NO_LAUNCH)
    const kept = await forecasts()
    await asOwner(ownerUrl, 'delete from planning.forecasts')
    const second = await deliverUpdateForecasts(jobs, message, NO_LAUNCH)

    expect(first).toEqual({ delivered: 'handled', outcome: '1 kept' })
    expect(kept).toHaveLength(1)
    expect(second).toEqual({
      delivered: 'duplicate',
      outcome: 'already handled',
    })
    expect(await forecasts()).toEqual([])
  })

  it('is only recorded as handled for an Athlete no longer there', async () => {
    const message = messageOf('match activities', uuidv7())

    const first = await deliverMatchActivities(jobs, message, NO_LAUNCH)
    const second = await deliverMatchActivities(jobs, message, NO_LAUNCH)

    expect([first, second]).toEqual([
      { delivered: 'handled', outcome: 'not a real athlete' },
      { delivered: 'duplicate', outcome: 'not a real athlete' },
    ])
  })
})

describe('a nightly step run twice', () => {
  it.each([
    ['sync thresholds', 'sync-thresholds', askForThresholds],
    ['catch up activities', 'catch-up-activities', askForCatchUps],
    ['deliver workouts', 'deliver-workouts', askForDeliveries],
    ['sync hevy workouts', 'sync-hevy-workouts', askForHevyReads],
    ['sync wellness', 'catch-up-wellness', askForWellnessCatchUps],
  ] as const)(
    'records one %s message, and counts the Athlete both times',
    async (type, name, askFor) => {
      const day = '2027-01-05'
      const before = (await recorded(type)).map(({ id }) => id)

      const counts = [await askFor(jobs, day), await askFor(jobs, day)]

      expect(counts).toEqual([1, 1])
      expect(
        (await recorded(type))
          .map(({ id }) => id)
          .filter((id) => !before.includes(id))
      ).toEqual([messageIdFor(`${name}:${athleteId}:${day}`)])
    }
  )
})
