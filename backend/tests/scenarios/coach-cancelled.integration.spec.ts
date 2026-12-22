import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { askCoach } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import { FAKE_USAGE } from '@/tests/fake-intervals/claude'
import { asOwner, waitForRows } from '@/tests/jobs'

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

// The next file's environment starts the API again, so this one leaves it stopped.
describe('a Coach call the runtime cancels mid-way', () => {
  it('still counts against the Spend Cap, at the most it may have cost', async () => {
    const id = uuidv7()
    // The fake Claude waits longer than the test runs before it answers.
    const asked = askCoach(
      environment,
      clerk,
      'user_cancelled',
      'slowly 30000 Why is Tuesday easy?',
      { id }
    ).catch(() => null)
    await waitForRows(
      ownerUrl,
      `select 1 from coaching.turns where id = '${id}' and held_micros > 0`,
      (rows) => rows.length === 1
    )

    // As Cloudflare cancels a Worker once its time after the client left runs out: none of its code runs after.
    await environment.stopService('api')
    await asked

    const [turn] = await asOwner(
      ownerUrl,
      'select outcome, cost_micros + held_micros as counted from coaching.turns where id = $1',
      [id]
    )
    expect(turn?.outcome).toBeNull()
    // The fake reads 1,000 tokens at $4 a million, and a call writes at most 16,000 at $20.
    expect(turn?.counted).toBeGreaterThanOrEqual(
      FAKE_USAGE.input_tokens * 4 + 16_000 * 20
    )
  })
})
