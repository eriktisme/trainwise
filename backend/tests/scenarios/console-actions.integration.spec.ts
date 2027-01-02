import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { AuditWhy, DoneAgain } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'
import { atRevenueCat, subscribed } from '@/tests/revenuecat'
import { AVAILABILITY } from '@/tests/season-plans'
import { serviceBinding } from '@/tests/service-binding'
import { watching } from '@/tests/watch'

const OPERATOR = 'owner@example.com'
const WHY: AuditWhy = { reason: 'answering_ticket', ticketNumber: 12 }
const USER = 'user_helped'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals', 'revenuecat', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3, daysBack: 7 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
  binding = await serviceBinding('Console')
})

afterAll(() => binding.dispose())

const checksOf = async () => {
  const page = await binding.backend.athlete(OPERATOR, WHY, athleteId)
  if (page === null) throw new Error('No Athlete.')
  return page.checks
}

const again = async (what: DoneAgain) => {
  const did = await binding.backend.doAgain(OPERATOR, WHY, athleteId, what)
  if (did === null || did.outcome === 'synthetic')
    throw new Error('Nothing was asked.')
  return did
}

const asksOf = (id: string, type: string) =>
  asOwner(
    ownerUrl,
    `select id from outbox.messages where athlete_id = $1 and type = $2`,
    [id, type]
  )

const linesOf = async (id: string) =>
  (
    await asOwner(
      ownerUrl,
      'select action, operator, reason, ticket_number from console.audit_lines where athlete_id = $1 order by id',
      [id]
    )
  ).map(({ action, ...line }) => {
    expect(line).toEqual({
      operator: OPERATOR,
      reason: WHY.reason,
      ticket_number: WHY.ticketNumber,
    })
    return action
  })

describe('doing something again from the console', () => {
  it('brings in an Activity no webhook told of, once for two presses, each with its audit lines', async () => {
    const { activities: before } = await checksOf()
    await athletes.fake('/_fake/activities/upload', { id: 'i901' })

    const minute = () => Math.floor(Date.now() / 60_000)
    const pressedIn = minute()
    const [one, two] = [await again('activities'), await again('activities')]
    const sameMinute = minute() === pressedIn

    const asked = await asksOf(athleteId, 'catch up activities')
    expect(asked).toHaveLength(sameMinute ? 1 : 2)
    expect(one).toMatchObject({ outcome: 'ran', alreadyAsked: false })
    expect(two).toMatchObject({ outcome: 'ran', alreadyAsked: sameMinute })
    const newest = (activities: typeof before) =>
      'newActivityAt' in activities
        ? Date.parse(activities.newActivityAt ?? '')
        : Number.NaN
    expect(newest(one.checks.activities)).toBeGreaterThan(newest(before))
    expect(await linesOf(athleteId)).toEqual([
      'opened_athlete',
      'asked_for_activities',
      'ran_checks_again',
      'asked_for_activities',
      'ran_checks_again',
    ])
  })

  it('sends again what failed, so the check on Delivery passes', async () => {
    await watching(environment, clerk, ownerUrl).approvePlan(USER, AVAILABILITY)
    await waitForRows(
      ownerUrl,
      `select status from providers.deliveries where athlete_id = '${athleteId}'`,
      (rows) => rows.length > 0 && rows.every(({ status }) => status === 'sent')
    )
    await asOwner(
      ownerUrl,
      `update providers.deliveries set status = 'failed', failure = 'unreachable' where athlete_id = $1`,
      [athleteId]
    )
    const before = await checksOf()

    const did = await again('delivery')

    expect(before.delivery.outcome).toBe('fail')
    expect(did).toMatchObject({
      outcome: 'ran',
      checks: { delivery: { outcome: 'pass' } },
    })
    expect(await linesOf(athleteId)).toContain('asked_for_delivery')
  })

  it('compares the Activities already stored with the plan again', async () => {
    const matches = () =>
      asOwner(
        ownerUrl,
        `select activity_id, status from training.activity_matches where athlete_id = $1`,
        [athleteId]
      )
    await waitForRows(
      ownerUrl,
      `select status from training.activity_matches where athlete_id = '${athleteId}'`,
      (rows) => rows.length > 0
    )
    const before = await matches()
    // As a comparison from before a fix would be, with nothing new to fetch.
    await asOwner(
      ownerUrl,
      `delete from training.activity_matches where athlete_id = $1`,
      [athleteId]
    )
    // Forgets the presses above, as a minute would, so this one asks anew.
    const forgotten = await asOwner(
      ownerUrl,
      `delete from outbox.messages where athlete_id = $1 and type in ('catch up activities', 'match activities') returning id`,
      [athleteId]
    )
    await asOwner(
      ownerUrl,
      `delete from outbox.handled_messages where message_id = any($1::uuid[])`,
      [forgotten.map(({ id }) => id)]
    )

    const did = await again('activities')

    expect(did.outcome).toBe('ran')
    expect(await matches()).toEqual(before)
  })

  it('reads a subscription RevenueCat never announced had ended, so the check on access fails', async () => {
    await subscribed(environment, ownerUrl, athleteId, 'active')
    const before = await checksOf()
    await atRevenueCat(environment, athleteId, 'expired')

    const did = await again('access')

    expect(before.access).toMatchObject({ outcome: 'pass', kind: 'paid' })
    expect(did).toMatchObject({
      outcome: 'ran',
      checks: { access: { outcome: 'fail', store: 'app store' } },
    })
    expect(await linesOf(athleteId)).toContain('asked_for_access')
  })

  it('asks nothing for a Synthetic Athlete or one who is gone', async () => {
    const synthetic = uuidv7()
    await asOwner(
      ownerUrl,
      `insert into athletes.athletes (id, user_id, synthetic, created_at) values ($1, 'user_made_up', true, now())`,
      [synthetic]
    )
    const ask = (id: string) =>
      binding.backend.doAgain(OPERATOR, WHY, id, 'access')

    expect(await ask(synthetic)).toEqual({ outcome: 'synthetic' })
    expect(await ask(uuidv7())).toBeNull()
    expect(await asksOf(synthetic, 'read entitlement')).toEqual([])
  })
})
