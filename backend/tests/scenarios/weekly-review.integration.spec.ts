import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { TIME_ZONE_HEADER, UpdatePage } from '@repo/contracts'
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

const USER = 'user_weekly_review'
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

// The Monday `weeksBack` weeks before this one.
const MONDAY = `date_trunc('week', $2::date)::date - 7 * $3::integer`

// Give or take 3%, so a move of less than that is inside the range.
const around = (likelySeconds: number) => ({
  fastestSeconds: Math.round(likelySeconds * 0.97),
  likelySeconds,
  slowestSeconds: Math.round(likelySeconds * 1.03),
})

// A Forecast kept for the week `weeksBack` before this one, as the jobs Worker keeps them.
const keepForecast = (
  goalEventId: string,
  weeksBack: number,
  likelySeconds: number
) =>
  asOwner(
    ownerUrl,
    `insert into planning.forecasts (athlete_id, goal_event_id, week_of, day, engine_version, engine_input, forecast)
     select a.id, $4, ${MONDAY}, ${MONDAY}, '0.0.0', '{}', $5
     from athletes.athletes a where a.user_id = $1`,
    [
      USER,
      today(),
      weeksBack,
      goalEventId,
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
    ]
  )

// A Win raised on the Wednesday of last Week, passed since, as the jobs Worker and Updates keep them.
const raiseWin = (kind: string) =>
  asOwner(
    ownerUrl,
    `insert into coaching.insights (id, athlete_id, kind, subject, reason, raised_on, passed_on)
     select $4, a.id, $5, $5, '{"code":"milestone","params":{}}', ${MONDAY} + 2, ${MONDAY} + 6
     from athletes.athletes a where a.user_id = $1`,
    [USER, today(), 1, uuidv7(), kind]
  )

describe('the Weekly Review', () => {
  it('reaches the phone once last Week is judged, with its smaller Wins and nothing to answer', async () => {
    const goalEventId = uuidv7()
    await worker.asUser(USER, async (user) => {
      const athlete = await signIn(user)
      const plan = uuidv7()
      await setAvailability(athlete, AVAILABILITY)
      await addGoalEvent(
        athlete,
        { ...halfMarathon(), id: goalEventId, date: inDays(120) },
        { id: uuidv7(), createdAt: new Date() }
      )
      await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
      await approveSeasonPlan(athlete, { id: plan })
    })
    // Last Week judged not kept at 04:00 this Monday, with the Forecast a Sunday run synced late had moved by then.
    await asOwner(
      ownerUrl,
      `insert into planning.kept_weeks (athlete_id, week_of, kept, planned_load, done_load, forecasts)
       select a.id, ${MONDAY}, false, 400.4, 250.2, $4 from athletes.athletes a where a.user_id = $1`,
      [USER, today(), 1, JSON.stringify([{ goalEventId, today: around(6300) }])]
    )
    await keepForecast(goalEventId, 2, 6600)
    await keepForecast(goalEventId, 1, 6600)
    await raiseWin('milestone-reached')
    await raiseWin('threshold-up')

    const response = await fetch(
      `${environment.services.api?.url}/v1/updates`,
      {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken(USER)}`,
          [TIME_ZONE_HEADER]: 'UTC',
        },
      }
    )
    const { weeklyReview } = UpdatePage.parse(await response.json())

    expect(weeklyReview).toMatchObject({
      kept: false,
      plannedLoad: 400,
      doneLoad: 250,
      wins: [{ kind: 'milestone-reached', win: true, notifies: false }],
      forecasts: [{ goalEventId, today: 'improved' }],
      ahead: { proposalIds: [] },
    })
    expect(weeklyReview?.wins).toHaveLength(1)
  })
})
