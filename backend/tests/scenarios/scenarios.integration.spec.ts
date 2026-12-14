import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Scenario, type ScenarioChange } from '@repo/contracts'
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
  currentVersionOf,
  daysFrom,
  halfMarathon,
  seasonPlanVersionsOf,
  sendCommands,
  today,
} from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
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

const explore = async (userId: string, change: ScenarioChange) => {
  const response = await fetch(
    `${environment.services.api?.url}/v1/scenarios`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ change }),
    }
  )
  return Scenario.parse(await response.json())
}

const messagesOf = (userId: string) =>
  asOwner(
    ownerUrl,
    `select m.id from outbox.messages m join athletes.athletes a on a.id = m.athlete_id where a.user_id = $1`,
    [userId]
  )

// The Monday after next, so the whole Week is still to come in every time zone.
const weekAfterNext = (): string => {
  const day = today()
  const toMonday = (8 - new Date(`${day}T00:00:00Z`).getUTCDay()) % 7 || 7
  return daysFrom(day, toMonday + 7)
}

describe('a Scenario', () => {
  it('is explored without changing the Season Plan or the watch, and made a Proposal and approved, gives the Weeks it showed', async () => {
    await withSeasonPlan('user_explores_scenario')
    const versions = await seasonPlanVersionsOf(
      ownerUrl,
      'user_explores_scenario'
    )
    const messages = await messagesOf('user_explores_scenario')
    const change = { kind: 'miss-week' as const, weekOf: weekAfterNext() }

    const explored = await explore('user_explores_scenario', change)

    expect(explored).toMatchObject({
      status: 'explored',
      proposal: { status: 'possible' },
    })
    expect(
      await seasonPlanVersionsOf(ownerUrl, 'user_explores_scenario')
    ).toEqual(versions)
    expect(await messagesOf('user_explores_scenario')).toEqual(messages)

    const id = uuidv7()
    const answers = await sendCommands(
      environment,
      clerk,
      'user_explores_scenario',
      [
        command('proposeScenario', { id, change }),
        command('approveProposal', { id }),
      ]
    )
    const [approved] = await asOwner(
      ownerUrl,
      'select plan from planning.season_plan_versions where id = $1',
      [await currentVersionOf(ownerUrl, 'user_explores_scenario')]
    )
    const weeks = new Map(
      approved?.plan.phases
        .flatMap((phase: { weeks: unknown[] }) => phase.weeks)
        .map((week: { startsOn: string }) => [week.startsOn, week])
    )

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    if (explored.status !== 'explored') throw new Error('Not explored.')
    for (const week of explored.weeks)
      expect(weeks.get(week.startsOn)).toMatchObject({
        trainingLoad: week.after.trainingLoad,
        minutes: week.after.minutes,
      })
  })

  it('says why it cannot be explored', async () => {
    await withSeasonPlan('user_explores_unknown_goal_event')
    const goalEventId = uuidv7()

    const explored = await explore('user_explores_unknown_goal_event', {
      kind: 'goal-event-priority',
      goalEventId,
      priority: 'B',
    })

    expect(explored).toEqual({
      status: 'refused',
      reason: {
        code: 'goal-event-not-found',
        params: { goalEvent: goalEventId },
      },
      breaks: [],
    })
  })
})
