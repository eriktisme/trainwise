import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  AthleteExport,
  ExportTokenState,
  MadeExportToken,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { exportWeeks } from '@/scripts/export-file'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  daysFrom,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const OWNER = 'user_export_owner'
const VICTIM = 'user_export_victim'
const OTHER = 'user_export_other'
const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string
let api: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
  api = environment.services.api?.url ?? ''
})

afterAll(async () => {
  await worker.close()
})

// The Monday `weeksBack` weeks before this one, in SQL.
const MONDAY = `date_trunc('week', $2::date)::date - 7 * $3::integer`
const lastMonday = () =>
  daysFrom(
    today(),
    -7 - ((new Date(`${today()}T00:00:00Z`).getUTCDay() + 6) % 7)
  )

const range = (likelySeconds: number) => ({
  fastestSeconds: likelySeconds - 120,
  likelySeconds,
  slowestSeconds: likelySeconds + 120,
})

const madeToken = async (userId: string): Promise<string> => {
  const response = await fetch(`${api}/v1/export-token`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return MadeExportToken.parse(await response.json()).token
}

const exportWith = (
  token: string,
  query = `from=${lastMonday()}&to=${today()}`
) =>
  fetch(`${api}/v1/export?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

const lastUsedOf = async (userId: string) => {
  const response = await fetch(`${api}/v1/export-token`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return ExportTokenState.parse(await response.json()).token?.lastUsedAt
}

/*
 * Last Week, as the jobs Worker would leave it: judged not kept, with the
 * Forecast kept for it and the week before, an Activity on its Tuesday, and
 * a Proposal drafted since and declined.
 */
const lastWeekOf = async (userId: string) => {
  const goalEventId = uuidv7()
  const proposalId = uuidv7()
  await worker.asUser(userId, async (user) => {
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
    await recordActivities(athlete, [
      {
        id: uuidv7(),
        sport: 'running',
        name: 'Tuesday intervals',
        startedAt: new Date(`${daysFrom(lastMonday(), 1)}T17:00:00Z`),
        durationSeconds: 3000,
        distanceMeters: 10_000,
        averageHeartRate: 160,
        averagePower: null,
        trainingLoad: 72,
      },
    ])
  })
  await asOwner(
    ownerUrl,
    `insert into planning.kept_weeks (athlete_id, week_of, kept, planned_load, done_load, forecasts)
     select a.id, ${MONDAY}, false, 400.4, 250.2, $4 from athletes.athletes a where a.user_id = $1`,
    [userId, today(), 1, JSON.stringify([{ goalEventId, today: range(6300) }])]
  )
  for (const [weeksBack, likelySeconds] of [
    [2, 6600],
    [1, 6400],
  ] as const)
    await asOwner(
      ownerUrl,
      `insert into planning.forecasts (athlete_id, goal_event_id, week_of, day, engine_version, engine_input, forecast)
       select a.id, $4, ${MONDAY}, ${MONDAY}, '0.0.0', '{}', $5 from athletes.athletes a where a.user_id = $1`,
      [
        userId,
        today(),
        weeksBack,
        goalEventId,
        {
          kind: 'range',
          engineVersion: '0.0.0',
          goalEventId,
          confidence: 'medium',
          today: range(likelySeconds),
          onTheDay: range(likelySeconds - 300),
          targets: [],
          factors: [],
          gaps: [],
          improvements: [],
        },
      ]
    )
  const answers = await sendCommands(environment, clerk, userId, [
    command('draftTestProposal', { id: proposalId }),
    command('declineProposal', { id: proposalId }),
  ])
  expect(answers.map(({ status }) => status)).toEqual(['accepted', 'accepted'])
  return { goalEventId, proposalId }
}

describe('the Export', () => {
  it('holds the Weeks, Proposals with their answers, Forecasts and Activities of the range, opened by the Export Token, which it marks used', async () => {
    const { goalEventId, proposalId } = await lastWeekOf(OWNER)
    const token = await madeToken(OWNER)
    // A session's Export is the Athlete's own, so it never marks the token.
    await exportWith(await clerk.sessionToken(OWNER))
    const beforeUse = await lastUsedOf(OWNER)

    const response = await exportWith(token)
    const exported = AthleteExport.parse(await response.json())

    expect(response.status).toBe(200)
    expect(beforeUse).toBeNull()
    expect(await lastUsedOf(OWNER)).toEqual(expect.any(String))
    expect(exported.weeks).toEqual([
      expect.objectContaining({
        weekOf: lastMonday(),
        kept: false,
        plannedLoad: 400,
        doneLoad: 250,
        forecastsWhenJudged: [{ goalEventId, today: range(6300) }],
        forecastMoves: [{ goalEventId, today: 'improved' }],
      }),
    ])
    expect(exported.proposals).toMatchObject([
      { id: proposalId, answer: 'declined' },
    ])
    expect(exported.proposals[0]?.changes[0]?.before?.minutes).toBe(
      (exported.proposals[0]?.changes[0]?.after?.minutes ?? 0) + 10
    )
    expect(exported.goalEvents).toMatchObject([
      {
        id: goalEventId,
        forecasts: [
          {
            weekOf: lastMonday(),
            confidence: 'medium',
            today: range(6400),
            onTheDay: range(6100),
          },
        ],
      },
    ])
    expect(exported.activities).toMatchObject([
      { name: 'Tuesday intervals', counted: true, trainingLoad: 72 },
    ])
  })

  it("gives another Athlete's token nothing of the first's, and opens nothing once deleted", async () => {
    await lastWeekOf(VICTIM)
    await madeToken(VICTIM)
    const other = await madeToken(OTHER)
    // The first Athlete's User named with the other's secret.
    const [prefix, , secret] = other.split('.')
    const forged = `${prefix}.${btoa(VICTIM).replace(/=+$/, '')}.${secret}`

    const theirs = AthleteExport.parse(await (await exportWith(other)).json())
    const forgedAnswer = await exportWith(forged)
    await fetch(`${api}/v1/export-token`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await clerk.sessionToken(OTHER)}` },
    })
    const deletedAnswer = await exportWith(other)

    expect(theirs).toMatchObject({
      weeks: [],
      proposals: [],
      goalEvents: [],
      activities: [],
    })
    expect(forgedAnswer.status).toBe(401)
    expect(deletedAnswer.status).toBe(401)
  })

  it('is refused to the token on a route that changes something', async () => {
    const token = await madeToken(OWNER)

    const response = await fetch(`${api}/v1/commands`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        commands: [command('declineProposal', { id: uuidv7() })],
      }),
    })

    expect(response.status).toBe(401)
  })

  it('is written to a file by the owner command, outside the repository', async () => {
    const token = await madeToken(OWNER)
    const folder = await mkdtemp(join(tmpdir(), 'trainwise-export-'))
    const out = join(folder, 'week.json')

    const written = await exportWeeks({
      apiUrl: api,
      token,
      from: lastMonday(),
      to: today(),
      out,
    })
    const refused = await exportWeeks({
      apiUrl: api,
      token,
      from: lastMonday(),
      to: today(),
      out: join(import.meta.dirname, 'export.json'),
    })

    expect(written.ok).toBe(true)
    expect(
      AthleteExport.safeParse(JSON.parse(await readFile(out, 'utf8'))).success
    ).toBe(true)
    expect(refused.ok).toBe(false)
    await rm(folder, { recursive: true })
  })
})
