import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { sql } from 'drizzle-orm'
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
import {
  AVAILABILITY,
  command,
  halfMarathon,
  sendCommands,
  today,
} from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  worker = await connect(database.workerUrl)
  ownerUrl = database.ownerUrl
})

afterAll(async () => {
  await worker.close()
})

const withSeasonPlan = (userId: string) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
  })

const report = (userId: string) =>
  sendCommands(environment, clerk, userId, [
    command('reportPain', {
      id: uuidv7(),
      area: 'knee',
      severity: 'severe',
      changesMovement: false,
    }),
  ])

const proposalsInUpdate = async (userId: string) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return UpdatePage.parse(await response.json()).proposals ?? []
}

describe('reporting pain', () => {
  it('is accepted, kept as the Athlete reported it, and drafts the Season Plan again', async () => {
    await withSeasonPlan('user_reports_pain')

    const answers = await report('user_reports_pain')
    // A waiting Draft made before the pain must not stay approvable, so the jobs Worker drafts again.
    const announced = await asOwner(
      ownerUrl,
      `select 1 from outbox.messages m
       join athletes.athletes a on a.id = m.athlete_id
       where a.user_id = 'user_reports_pain' and m.type = 'season plan inputs changed'`
    )
    const kept = await worker.asUser('user_reports_pain', async (user) => {
      const { tx } = await signIn(user)
      return (
        await tx.execute<{
          area: string
          severity: string
          changes_movement: boolean
        }>(
          sql`select area, severity, changes_movement from planning.pain_reports`
        )
      ).rows
    })

    expect(answers).toMatchObject([{ status: 'accepted' }])
    expect(kept).toEqual([
      { area: 'knee', severity: 'severe', changes_movement: false },
    ])
    expect(announced).toHaveLength(1)
  })

  // Waits on #113: stopping a new Athlete's first Week lowers the next Week's load limit until draftProposal trims it.
  it.fails('reaches the phone as a Proposal that says to see a professional', async () => {
    await withSeasonPlan('user_reports_severe_pain')

    await report('user_reports_severe_pain')
    const proposals = await proposalsInUpdate('user_reports_severe_pain')

    expect(
      proposals.map(({ reasons }) => reasons.map(({ code }) => code))
    ).toEqual([['pain-eased', 'see-a-professional']])
  })

  it('is refused for a place outside the closed list', async () => {
    const answers = await sendCommands(
      environment,
      clerk,
      'user_reports_elsewhere',
      [
        command('reportPain', {
          id: uuidv7(),
          area: 'shoulder' as 'upper-body',
          severity: 'mild',
          changesMovement: false,
        }),
      ]
    )

    expect(answers).toMatchObject([
      { status: 'refused', reason: 'invalid payload' },
    ])
  })
})
