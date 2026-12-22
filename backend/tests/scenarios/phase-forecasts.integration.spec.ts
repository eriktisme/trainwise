import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { AVAILABILITY, halfMarathon, inDays, today } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const USER = 'user_phase_forecasts'
const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

// Give or take 3%, so a move of less than that is inside the range.
const around = (likelySeconds: number) => ({
  fastestSeconds: Math.round(likelySeconds * 0.97),
  likelySeconds,
  slowestSeconds: Math.round(likelySeconds * 1.03),
})

// A Forecast of `likelySeconds` kept for the week `weeksBack` before this one, as the jobs Worker keeps them.
const keep = (goalEventId: string, weeksBack: number, likelySeconds: number) =>
  asOwner(
    ownerUrl,
    `insert into planning.forecasts (athlete_id, goal_event_id, week_of, day, engine_version, engine_input, forecast)
     select a.id, $2, w.monday, w.monday, '0.0.0', '{}', $4
     from athletes.athletes a,
       (select date_trunc('week', $3::date)::date - 7 * $5::integer as monday) w
     where a.user_id = $1`,
    [
      USER,
      goalEventId,
      today(),
      {
        kind: 'range',
        engineVersion: '0.0.0',
        goalEventId,
        confidence: 'medium',
        today: around(likelySeconds),
        onTheDay: around(likelySeconds),
        targets: [],
        factors: [],
        gaps: [],
        improvements: [],
      },
      weeksBack,
    ]
  )

describe("how the current Phase moved each Goal Event's Forecast", () => {
  it('reaches the phone after an Update, a move inside the range held', async () => {
    const improved = uuidv7()
    const held = uuidv7()
    const slipped = uuidv7()
    await worker.asUser(USER, async (user) => {
      const athlete = await signIn(user)
      const plan = uuidv7()
      await setAvailability(athlete, AVAILABILITY)
      for (const [id, priority, days] of [
        [improved, 'A', 120],
        [held, 'B', 130],
        [slipped, 'C', 140],
      ] as const)
        await addGoalEvent(
          athlete,
          { ...halfMarathon(), id, priority, date: inDays(days) },
          { id: uuidv7(), createdAt: new Date() }
        )
      // Its first Phase began this Monday.
      await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
      await approveSeasonPlan(athlete, { id: plan })
    })
    for (const [id, then] of [
      [improved, 6600],
      [held, 6400],
      [slipped, 6000],
    ] as const) {
      await keep(id, 1, then)
      await keep(id, 0, 6300)
    }

    const response = await fetch(
      `${environment.services.api?.url}/v1/updates`,
      {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken(USER)}`,
        },
      }
    )
    const { forecasts = [] } = UpdatePage.parse(await response.json())

    expect(
      forecasts.map(({ goalEventId, phase }) => ({ goalEventId, ...phase }))
    ).toMatchObject([
      {
        goalEventId: improved,
        anchor: true,
        since: { confidence: 'medium', onTheDay: { likelySeconds: 6600 } },
        today: 'improved',
        onTheDay: 'improved',
      },
      { goalEventId: held, anchor: false, today: 'held', onTheDay: 'held' },
      { goalEventId: slipped, today: 'slipped', onTheDay: 'slipped' },
    ])
  })
})
