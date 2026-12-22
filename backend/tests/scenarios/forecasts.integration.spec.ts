import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { messageIdFor } from '@/domain/outbox'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import {
  command,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
const USER = 'user_forecasts'
const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string
const goalEventId = uuidv7()

// One a week, kept in place as it is worked out again, with the Activities it rests on and whether measuring had reached the newest.
const STORED = `select jsonb_array_length(engine_input->'activities') as activities,
    engine_input->'activities'->-1->'paceByHeartRate' <> 'null' as measured, forecast
  from planning.forecasts where goal_event_id = '${goalEventId}'`

// A connected Athlete with no Activities yet, and a 10 km eight weeks away.
beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 0 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
  await sendCommands(environment, clerk, USER, [
    command('addGoalEvent', {
      ...halfMarathon(),
      id: goalEventId,
      name: 'Summer 10 km',
      date: inDays(56),
      distanceMeters: 10_000,
    }),
  ])
})

describe("a Goal Event's Forecast", () => {
  it('is worked out again once a new Activity is matched and again once it is measured, and the next Update brings it', async () => {
    // Worked out once the Goal Event was added, from the Thresholds alone.
    await waitForRows(ownerUrl, STORED, (rows) =>
      rows.some(({ activities }) => activities === 0)
    )

    await athletes.fake('/_fake/activities/upload', {
      id: 'i801',
      type: 'Run',
      name: 'Tempo run',
    })
    await athletes.fake('/_fake/webhooks/send', {
      to: `${environment.services.api?.url}/providers/intervals/webhook`,
      secret: LOCAL_WEBHOOK_SECRET,
      events: [
        {
          type: 'ACTIVITY_UPLOADED',
          activityId: 'i801',
          timestamp: new Date().toISOString(),
        },
      ],
    })
    // Measuring finds the heart rate that tells an easy run from a hard one, after matching.
    const [stored] = await waitForRows(ownerUrl, STORED, (rows) =>
      rows.some(({ activities, measured }) => activities === 1 && measured)
    )
    const { forecasts } = await athletes.updateOf(USER)

    expect(forecasts).toMatchObject([
      {
        goalEventId,
        confidence: stored?.forecast.confidence,
        today: stored?.forecast.today,
        onTheDay: stored?.forecast.onTheDay,
        gaps: stored?.forecast.gaps,
      },
    ])
    const [forecast] = forecasts ?? []
    expect(forecast?.history.map(({ day }) => day)).toEqual([forecast?.day])
  })

  it('is asked for every night for each real Athlete with a Goal Event ahead', async () => {
    await runCron(environment, NIGHTLY)

    expect(
      await waitForRows(
        ownerUrl,
        `select 1 from outbox.messages where id = '${messageIdFor(`update-forecasts:${athleteId}:${today()}`)}'`,
        (rows) => rows.length === 1
      )
    ).toHaveLength(1)
  })

  it('is gone with its Goal Event, from the store and from the next Update', async () => {
    await sendCommands(environment, clerk, USER, [
      command('removeGoalEvent', { id: goalEventId }),
    ])

    expect(
      await asOwner(
        ownerUrl,
        `select 1 from planning.forecasts where goal_event_id = '${goalEventId}'`
      )
    ).toEqual([])
    expect((await athletes.updateOf(USER)).forecasts).toEqual([])
  })
})
