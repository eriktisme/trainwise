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
import { agreeTo } from '@/tests/consents'
import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { objectiveLine } from '@/tests/logs'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'

const RELAY = '0 * * * *'
const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

/*
 * An approved Season Plan, and a Workout missed on today's weekday in each
 * of the last three weeks, so the next Update notices a weekday missed
 * again and again. Marked missed directly, so no Proposal answers them,
 * once the matching approving asked for is done, which would unmark them.
 */
const missingOneWeekday = async (
  userId: string,
  { coachOn = true }: { readonly coachOn?: boolean } = {}
): Promise<string> => {
  const athleteId = await worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    if (coachOn) await agreeTo(athlete, 'coach')
    const plan = uuidv7()
    // A free fourth day, so a Workout too short to shorten can still move, whatever weekday the plan starts on.
    await setAvailability(athlete, {
      ...AVAILABILITY,
      preferredDays: [
        ...AVAILABILITY.preferredDays,
        { day: 'saturday', times: ['morning'] },
      ],
    })
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    return athlete.athleteId
  })
  await runCron(environment, RELAY)
  await waitForRows(
    ownerUrl,
    `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
     where m.athlete_id = '${athleteId}' and m.type = 'match activities'`,
    (rows) => rows.length > 0
  )
  for (const week of [1, 2, 3])
    await asOwner(
      ownerUrl,
      `insert into training.missed_workouts (workout_id, athlete_id, date, sport)
       values ($1, $2, $3, 'running')`,
      [uuidv7(), athleteId, inDays(-7 * week)]
    )
  return athleteId
}

const update = async (userId: string): Promise<UpdatePage> => {
  const response = await fetch(
    `${environment.services.api?.url}/v1/updates?coachTurns=1`,
    { headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` } }
  )
  expect(response.status).toBe(200)
  return UpdatePage.parse(await response.json())
}

const PREPARE = `select m.id, h.duplicates from outbox.messages m
  left join outbox.handled_messages h on h.message_id = m.id
  where m.type = 'prepare proposal' and m.athlete_id = `

const preparedTurns = (athleteId: string) =>
  asOwner(
    ownerUrl,
    `select t.outcome, t.cost_micros, i.suggests_id from coaching.turns t
     join coaching.insights i on i.id = t.insight_id where t.athlete_id = $1`,
    [athleteId]
  )

describe('the Coach, after an Update raises an Insight that calls for a change', () => {
  it('prepares one Proposal with its explanation, which the Insight points at, once however often it is asked', async () => {
    const athleteId = await missingOneWeekday('user_prepared_for')

    await update('user_prepared_for')
    const [turn] = await waitForRows(
      ownerUrl,
      `select outcome, suggests_id from coaching.turns t join coaching.insights i on i.id = t.insight_id
       where t.athlete_id = '${athleteId}' and i.suggests_id is not null and t.outcome is not null`,
      (rows) => rows.length === 1
    )
    const page = await update('user_prepared_for')
    // The queue may deliver it again; the turn named after the Insight is found kept.
    await asOwner(
      ownerUrl,
      `update outbox.messages set relayed_at = null where type = 'prepare proposal' and athlete_id = $1`,
      [athleteId]
    )
    await runCron(environment, RELAY)
    await waitForRows(
      ownerUrl,
      `${PREPARE}'${athleteId}' and h.duplicates = 1`,
      (rows) => rows.length === 1
    )

    expect(turn?.outcome).toBe('answered')
    expect(page.proposals?.map(({ id }) => id)).toContain(turn?.suggests_id)
    expect(page.insights).toEqual([
      expect.objectContaining({
        kind: 'missed-workouts-pattern',
        suggests: { kind: 'proposal', id: turn?.suggests_id },
      }),
    ])
    expect(page.coachTurns).toEqual([
      expect.objectContaining({
        outcome: 'answered',
        proposalIds: [turn?.suggests_id],
        insightId: page.insights?.[0]?.id,
      }),
    ])
    expect(page.coachTurns?.[0]?.answer).toMatch(/accept it in the app/)
    // Four calls through the Message Batches API, each 1,000 tokens in and 100 out at half of $4 and $20 a million.
    expect(await preparedTurns(athleteId)).toEqual([
      expect.objectContaining({ cost_micros: 4 * 3000 }),
    ])
    // The Workflow deletes the turn's batches at Anthropic once it settled, so in time none is left to record.
    await waitForRows(
      ownerUrl,
      `select id from coaching.batches where athlete_id = '${athleteId}'`,
      (rows) => rows.length === 0
    )
  })

  it('prepares nothing once the athlete turned preparing Proposals off', async () => {
    const athleteId = await missingOneWeekday('user_prepares_nothing')
    await sendCommands(environment, clerk, 'user_prepares_nothing', [
      command('setCoachSettings', { prepareProposals: false }),
    ])

    const page = await update('user_prepares_nothing')

    expect(page.insights?.map(({ kind }) => kind)).toEqual([
      'missed-workouts-pattern',
    ])
    expect(await asOwner(ownerUrl, `${PREPARE}$1`, [athleteId])).toEqual([])
  })

  it('prepares nothing while the Athlete has not turned the Coach on', async () => {
    const athleteId = await missingOneWeekday('user_coach_not_on', {
      coachOn: false,
    })

    const page = await update('user_coach_not_on')

    expect(page.insights?.map(({ kind }) => kind)).toEqual([
      'missed-workouts-pattern',
    ])
    expect(await asOwner(ownerUrl, `${PREPARE}$1`, [athleteId])).toEqual([])
  })

  it('notices and prepares nothing once the subscription ended', async () => {
    const athleteId = await missingOneWeekday('user_subscription_ended')
    await asOwner(
      ownerUrl,
      `insert into athletes.entitlements (athlete_id, ends_at) values ($1, now() - interval '1 day')`,
      [athleteId]
    )

    const page = await update('user_subscription_ended')

    expect(page.insights).toEqual([])
    expect(await asOwner(ownerUrl, `${PREPARE}$1`, [athleteId])).toEqual([])
  })

  it('asks the model nothing once the month’s spend is near the Spend Cap', async () => {
    const athleteId = await missingOneWeekday('user_near_cap')
    await asOwner(
      ownerUrl,
      `insert into coaching.turns (id, athlete_id, conversation_id, question, outcome, cost_micros)
       values ($1, $2, $3, 'Why?', 'answered', 8000000)`,
      [uuidv7(), athleteId, uuidv7()]
    )

    await update('user_near_cap')
    // The message starts a Workflow, which ends the turn.
    await waitForRows(
      ownerUrl,
      `select 1 from coaching.turns where athlete_id = '${athleteId}' and outcome is not null and insight_id is not null`,
      (rows) => rows.length === 1
    )

    expect(await preparedTurns(athleteId)).toEqual([
      { outcome: 'over cap', cost_micros: 0, suggests_id: null },
    ])
  })

  it('drafts nothing once a reply takes the month’s spend past the near-cap line', async () => {
    const athleteId = await missingOneWeekday('user_crosses_near_cap')
    // Two calls at 3,000 each stay under the line; the third, the one that drafts, crosses it.
    await asOwner(
      ownerUrl,
      `insert into coaching.turns (id, athlete_id, conversation_id, question, outcome, cost_micros)
       values ($1, $2, $3, 'Why?', 'answered', 7993000)`,
      [uuidv7(), athleteId, uuidv7()]
    )

    await update('user_crosses_near_cap')
    await waitForRows(
      ownerUrl,
      `select 1 from coaching.turns where athlete_id = '${athleteId}' and outcome is not null and insight_id is not null`,
      (rows) => rows.length === 1
    )

    expect(await preparedTurns(athleteId)).toEqual([
      { outcome: 'over cap', cost_micros: 3 * 3000, suggests_id: null },
    ])
  })

  it('logs what the turn used when the Athlete dismisses the Insight part-way', async () => {
    const athleteId = await missingOneWeekday('user_dismisses_part_way')
    await update('user_dismisses_part_way')
    await waitForRows(
      ownerUrl,
      `select 1 from coaching.batches where athlete_id = '${athleteId}' and id is not null`,
      (rows) => rows.length > 0
    )

    // Between two of its calls, each at least 200 ms apart.
    await asOwner(
      ownerUrl,
      'update coaching.insights set dismissed_at = now() where athlete_id = $1',
      [athleteId]
    )
    const line = await objectiveLine(
      'jobs',
      'coach turn used',
      ({ reason }) => reason === 'failed'
    )
    const [turn] = await preparedTurns(athleteId)

    expect(turn?.outcome).toBe('failed')
    expect(line.micros).toBe(turn?.cost_micros)
  })

  it('calls the model no further once access ends part-way, and keeps the Insight for a week', async () => {
    const user = 'user_access_ends_part_way'
    const athleteId = await missingOneWeekday(user)
    await update(user)
    await waitForRows(
      ownerUrl,
      `select 1 from coaching.batches where athlete_id = '${athleteId}' and id is not null`,
      (rows) => rows.length > 0
    )

    await asOwner(
      ownerUrl,
      `insert into athletes.entitlements (athlete_id, ends_at) values ($1, now() - interval '1 day')`,
      [athleteId]
    )
    await waitForRows(
      ownerUrl,
      `select 1 from coaching.turns where athlete_id = '${athleteId}' and outcome is not null`,
      (rows) => rows.length === 1
    )
    const [turn] = await preparedTurns(athleteId)
    const page = await update(user)

    expect(turn).toMatchObject({ outcome: 'failed', suggests_id: null })
    // All of it takes four calls.
    expect(Number(turn?.cost_micros)).toBeLessThan(4 * 3000)
    expect(page.insights?.map(({ kind }) => kind)).toEqual([
      'missed-workouts-pattern',
    ])
    // Left out rather than null, which would take the last one off the phone.
    expect(page).not.toHaveProperty('weeklyReview')

    const raisedDaysAgo = async (days: number) => {
      await asOwner(
        ownerUrl,
        'update coaching.insights set raised_on = $1 where athlete_id = $2',
        [inDays(-days), athleteId]
      )
      return (await update(user)).insights?.length
    }
    // Without a time zone it may be tomorrow for them already, so not on the sixth.
    expect(await raisedDaysAgo(5)).toBe(1)
    expect(await raisedDaysAgo(7)).toBe(0)
  })
})
