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

const forecastOn = (day: string) =>
  `select forecast->>'kind' as kind from planning.forecasts
   where goal_event_id = '${goalEventId}' and day = '${day}'`

// A connected Athlete with no Activities yet, and a 10 km eight weeks away.
beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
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
  it('is worked out once a new Activity is matched, and the next Update brings it as a range', async () => {
    // Nothing to forecast from yet, so the Goal Event's Forecast says so rather than guessing.
    await waitForRows(ownerUrl, forecastOn(today()), (rows) =>
      rows.some(({ kind }) => kind === 'none')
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
    await waitForRows(ownerUrl, forecastOn(today()), (rows) =>
      rows.some(({ kind }) => kind === 'range')
    )
    const { forecasts } = await athletes.updateOf(USER)

    expect(forecasts).toMatchObject([
      { goalEventId, day: today(), history: [{ day: today() }] },
    ])
    const [forecast] = forecasts ?? []
    expect(forecast?.today?.likelySeconds).toBeGreaterThan(0)
    expect(forecast?.onTheDay?.slowestSeconds).toBeGreaterThan(
      forecast?.onTheDay?.fastestSeconds ?? Infinity
    )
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
