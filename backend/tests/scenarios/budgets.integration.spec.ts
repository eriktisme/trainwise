import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { askCoach } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  seasonPlanVersionsOf,
  sendCommands,
  today,
} from '@/tests/season-plans'

import wrangler from '../../workers/api/wrangler.json' with { type: 'json' }

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

// Disconnecting with nothing connected spends the Intervals.icu budget without calling Intervals.icu.
const disconnectAs = async (userId: string): Promise<Response> =>
  fetch(`${environment.services.api?.url ?? ''}/v1/providers/intervals`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })

const budget = wrangler.ratelimits.find(
  ({ name }) => name === 'INTERVALS_LIMIT'
)?.simple

// Unique per run, so a limiter's count left from an earlier run in the same window cannot change the outcome.
const run = crypto.randomUUID()

describe('budgets', () => {
  /*
   * Miniflare's window is fixed to the clock, so a window can end mid-test and
   * reset the count; twice the limit and one more reaches 429 either way.
   */
  it('turns an athlete away once their budget is spent, and only them', async () => {
    if (budget === undefined) throw new Error('INTERVALS_LIMIT has no budget.')
    const spender = `user_spender_${run}`
    const answers: Response[] = []
    for (let request = 0; request <= 2 * budget.limit; request++)
      answers.push(await disconnectAs(spender))

    const someoneElse = await disconnectAs(`user_bystander_${run}`)

    const refused = answers.filter(({ status }) => status === 429)
    expect(refused.length).toBeGreaterThan(0)
    expect(refused[0]?.headers.get('Retry-After')).toBe(String(budget.period))
    expect(
      answers.filter(({ status }) => status !== 429).map(({ status }) => status)
    ).toEqual(
      Array.from({ length: answers.length - refused.length }, () => 200)
    )
    expect(someoneElse.status).toBe(200)
  })
})

describe('Drafts the phone asks for', () => {
  it('refuses each one past the budget as a Command, and stores no Version for it', async () => {
    const drafts = wrangler.ratelimits.find(
      ({ name }) => name === 'DRAFTS_LIMIT'
    )?.simple
    if (drafts === undefined) throw new Error('DRAFTS_LIMIT has no budget.')
    const userId = `user_drafter_${run}`
    await sendCommands(environment, clerk, userId, [
      command('setAvailability', AVAILABILITY),
    ])

    const answers = await sendCommands(
      environment,
      clerk,
      userId,
      Array.from({ length: 2 * drafts.limit + 1 }, () =>
        command('draftSeasonPlan', { id: uuidv7(), startsOn: today() })
      )
    )

    const refused = answers.filter(({ status }) => status === 'refused')
    expect(answers[0]?.status).toBe('accepted')
    expect(refused.length).toBeGreaterThan(0)
    expect(refused).toEqual(
      refused.map(() => expect.objectContaining({ reason: 'too many drafts' }))
    )
    expect(await seasonPlanVersionsOf(ownerUrl, userId)).toHaveLength(
      answers.length - refused.length
    )
  })
})

describe('a Draft the phone sends again', () => {
  // More than twice the budget, so a window ending mid-test cannot hide a spend.
  it('is answered from the ledger every time, without spending the budget', async () => {
    const drafts = wrangler.ratelimits.find(
      ({ name }) => name === 'DRAFTS_LIMIT'
    )?.simple
    if (drafts === undefined) throw new Error('DRAFTS_LIMIT has no budget.')
    const userId = `user_resender_${run}`
    await sendCommands(environment, clerk, userId, [
      command('setAvailability', AVAILABILITY),
    ])
    const draft = command('draftSeasonPlan', {
      id: uuidv7(),
      startsOn: today(),
    })

    const answers: string[] = []
    for (let send = 0; send <= 2 * drafts.limit; send++)
      for (const { status } of await sendCommands(environment, clerk, userId, [
        draft,
      ]))
        answers.push(status)

    expect(answers).toEqual(answers.map(() => 'accepted'))
    expect(answers).toHaveLength(2 * drafts.limit + 1)
  })
})

describe('a message to the Coach sent again while it is answered', () => {
  // More than twice the budget, so a window ending mid-test cannot hide a spend.
  it('waits on the request answering it, every time, without spending the Coach’s budget', async () => {
    const coach = wrangler.ratelimits.find(
      ({ name }) => name === 'COACH_LIMIT'
    )?.simple
    if (coach === undefined) throw new Error('COACH_LIMIT has no budget.')
    const userId = `user_waiter_${run}`
    const ids = { id: uuidv7(), conversationId: uuidv7() }
    // As a phone that lost its signal sends it again, while the first request still waits on the model.
    // Longer than the sends take, yet short enough to wait for: Miniflare keeps a request its client left running, so aborting it would not stop its writes.
    const text = 'slowly 6000 Why is Tuesday easy?'
    const first = askCoach(environment, clerk, userId, text, ids)
    const endings: string[] = []
    try {
      while (
        (
          await asOwner(
            ownerUrl,
            'select 1 from coaching.turns where id = $1',
            [ids.id]
          )
        ).length === 0
      );
      for (let send = 0; send <= 2 * coach.limit; send++) {
        const { status, events } = await askCoach(
          environment,
          clerk,
          userId,
          text,
          ids
        )
        const last = events.at(-1)
        endings.push(last?.type === 'done' ? last.outcome : String(status))
      }
    } finally {
      // Settled before the test ends, so it writes nothing while others run.
      await first.catch(() => {})
    }

    // Once the first request settles, a send replays its answer, which spends the Coach's budget no more than a wait.
    expect(endings).toEqual(
      endings.map((ending) =>
        ending === 'answered' ? 'answered' : 'answering'
      )
    )
    expect(
      endings.filter((ending) => ending === 'answering').length
    ).toBeGreaterThan(coach.limit)
    expect((await first).events.at(-1)).toEqual({
      type: 'done',
      outcome: 'answered',
    })
  })
})
