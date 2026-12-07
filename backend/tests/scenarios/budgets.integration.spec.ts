import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'

import wrangler from '../../workers/api/wrangler.json' with { type: 'json' }

const clerk = await localClerk()
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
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
