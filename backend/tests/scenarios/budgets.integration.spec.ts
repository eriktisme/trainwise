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

describe('budgets', () => {
  it('turns an athlete away once their budget is spent, and only them', async () => {
    if (budget === undefined) throw new Error('INTERVALS_LIMIT has no budget.')
    const within: number[] = []
    for (let request = 0; request < budget.limit; request++)
      within.push((await disconnectAs('user_spender')).status)

    const past = await disconnectAs('user_spender')
    const someoneElse = await disconnectAs('user_bystander')

    expect(within).toEqual(Array.from({ length: budget.limit }, () => 200))
    expect(past.status).toBe(429)
    expect(past.headers.get('Retry-After')).toBe(String(budget.period))
    expect(someoneElse.status).toBe(200)
  })
})
