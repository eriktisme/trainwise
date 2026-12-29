import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { AuditWhy } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { NO_LAUNCH } from '@/tests/launch'
import { atRevenueCat } from '@/tests/revenuecat'
import { serviceBinding } from '@/tests/service-binding'

import { openSubscriptionTab } from './subscription'

const OPERATOR = 'owner@example.com'
const WHY: AuditWhy = { reason: 'answering_ticket', ticketNumber: 7 }
const LAUNCH_AT = '2099-01-01T00:00:00.000Z'

let environment: TestEnvironment
let ownerUrl: string
let consoleUrl: string
let api: Connection
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['console', 'jobs', 'revenuecat'],
    settings: { launchAt: LAUNCH_AT, betaTesters: 'everyone before launch' },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  consoleUrl = database.consoleUrl
  api = await connect(database.workerUrl)
  binding = await serviceBinding('Console')
})

afterAll(async () => {
  await binding.dispose()
  await api.close()
})

const signUp = (userId: string): Promise<string> =>
  api.asUser(userId, async (user) => (await signIn(user)).athleteId)

/** Stores a monthly subscription that ends, or ended, this many hours from now. */
const store = (athleteId: string, hours: number) =>
  asOwner(
    ownerUrl,
    `insert into athletes.entitlements (athlete_id, active, ends_at, kind, product_id, store, billing, renews, had_trial, read_at)
     values ($1, true, now() + $2 * interval '1 hour', 'paid', 'product-secret', 'app store', 'monthly', true, true, '2026-12-01T08:00:00Z')`,
    [athleteId, hours]
  )

const stored = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select * from athletes.entitlements where athlete_id = $1',
    [athleteId]
  )

const linesOf = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select operator, action, reason, ticket_number from console.audit_lines where athlete_id = $1',
    [athleteId]
  )

const open = async (athleteId: string) => {
  const tab = await binding.backend.subscriptionOf(OPERATOR, WHY, athleteId)
  if (tab === null) throw new Error('No Athlete.')
  return tab
}

const LINE = {
  operator: OPERATOR,
  action: 'opened_subscription_tab',
  reason: 'answering_ticket',
  ticket_number: 7,
}

describe('the Subscription tab', () => {
  it('warns when RevenueCat gives access and what is stored does not, and only looks', async () => {
    const athleteId = await signUp('user_paid')
    await store(athleteId, -2)
    await atRevenueCat(environment, athleteId, 'active', true)
    await asOwner(
      ownerUrl,
      `insert into coaching.turns (id, athlete_id, conversation_id, question, cost_micros, held_micros, asked_at)
       values ($1, $2, $1, 'How do I taper?', 2000000, 1000, now())`,
      [uuidv7(), athleteId]
    )
    const before = await stored(athleteId)

    const tab = await open(athleteId)

    expect(tab).toMatchObject({
      stored: { active: false, billing: 'monthly', store: 'app store' },
      hadTrial: true,
      revenueCat: {
        outcome: 'read',
        entitlement: { active: true, kind: 'paid', renews: true },
        differences: ['access'],
        sandbox: true,
      },
      spend: { spentMicros: 2_001_000 },
    })
    expect(JSON.stringify(tab)).not.toContain('secret')
    expect(await stored(athleteId)).toEqual(before)
    expect(await linesOf(athleteId)).toEqual([LINE])
  })

  it('shows free access before launch as TrainWise’s own, which RevenueCat not knowing them does not contradict', async () => {
    expect(await open(await signUp('user_beta'))).toMatchObject({
      access: {
        active: true,
        from: 'free before launch',
        endsAt: LAUNCH_AT,
      },
      stored: null,
      revenueCat: { outcome: 'customer not found' },
    })
  })

  it('still shows what is stored while RevenueCat is down', async () => {
    const athleteId = await signUp('user_down')
    await store(athleteId, 24)
    await fetch(
      `${environment.services.revenuecat?.url}/_fake/revenuecat/fail`,
      {
        method: 'POST',
        body: JSON.stringify({ status: 503, retryAfter: '30' }),
      }
    )

    expect(await open(athleteId)).toMatchObject({
      access: { active: true, from: 'own' },
      stored: { active: true, readAt: '2026-12-01T08:00:00.000Z' },
      revenueCat: {
        outcome: 'unavailable',
        why: 'down',
        retryAfterSeconds: 30,
      },
    })
  })

  it('has written its line and let the Athlete go before it asks RevenueCat', async () => {
    const athleteId = await signUp('user_waiting')
    const operators = await connect(consoleUrl, { login: 'console' })
    let linesWhenAsked: unknown
    try {
      await openSubscriptionTab(
        operators,
        OPERATOR,
        WHY,
        athleteId,
        NO_LAUNCH,
        async () => {
          linesWhenAsked ??= await linesOf(athleteId)
          return { outcome: 'failed' }
        }
      )
    } finally {
      await operators.close()
    }

    // Another connection sees the line only once the look's transaction, and the lock with it, is over.
    expect(linesWhenAsked).toEqual([LINE])
  })
})
