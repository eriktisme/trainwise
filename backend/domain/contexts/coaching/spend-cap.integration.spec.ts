import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { AuditWhy, UpdatePage } from '@repo/contracts'
import { sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type ConsoleConnection,
} from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { agreeTo } from '@/tests/consents'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner } from '@/tests/jobs'
import { serviceBinding } from '@/tests/service-binding'

import { postgresCoachTurns } from './adapters/postgres'
import { HIGHEST_SPEND_CAP, SPEND_CAP } from './domain/spend'

const OPERATOR = 'owner@example.com'
const WHY: AuditWhy = { reason: 'athlete_asked_by_email' }
const DOLLAR = 1_000_000

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let api: Connection
let support: ConsoleConnection
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
  support = await connect(database.consoleUrl, { login: 'console' })
  binding = await serviceBinding('Console')
})

afterAll(async () => {
  await binding.dispose()
  await support.close()
  await api.close()
})

const now = new Date()
/** The first of the month `ahead` of this one, in UTC. */
const monthAhead = (ahead: number) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + ahead, 1))
const dayOf = (at: Date) => at.toISOString().slice(0, 10)
const resetsOn = dayOf(monthAhead(1))

const newAthlete = (userId: string): Promise<string> =>
  api.asUser(userId, async (user) => {
    const { athleteId } = await signIn(user)
    await agreeTo(user.forAthlete(athleteId), 'coach')
    return athleteId
  })

const newSynthetic = async (): Promise<string> => {
  const id = uuidv7()
  await asOwner(
    ownerUrl,
    `insert into athletes.athletes (id, user_id, synthetic, created_at) values ($1, $2, true, now())`,
    [id, `user_made_up_${id}`]
  )
  return id
}

const raise = (athleteId: string, dollars: number, until = resetsOn) =>
  binding.backend.raiseSpendCap(OPERATOR, WHY, athleteId, {
    capMicros: dollars * DOLLAR,
    resetsOn: until,
  })

const raisesOf = async (athleteId: string) =>
  (
    await asOwner(
      ownerUrl,
      'select cap_micros from coaching.spend_cap_raises where athlete_id = $1 order by cap_micros',
      [athleteId]
    )
  ).map(({ cap_micros }) => Number(cap_micros) / DOLLAR)

/** The cap the Coach holds each call of theirs to, in the month that begins at `monthStart`. */
const capOf = async (userId: string, monthStart: Date) =>
  (
    await postgresCoachTurns((work) =>
      api.asUser(userId, async (user) => work(await signIn(user)))
    ).spendSince(monthStart)
  ).capMicros

describe('raising a Spend Cap', () => {
  it('holds for that Athlete and this month alone, once for two presses, and tells their phone', async () => {
    const athleteId = await newAthlete('user_raised')
    await newAthlete('user_not_raised')
    await asOwner(
      ownerUrl,
      `insert into coaching.turns (id, athlete_id, conversation_id, question, cost_micros)
       values ($1, $2, $1, 'How do I taper?', $3)`,
      [uuidv7(), athleteId, 12 * DOLLAR]
    )
    const before = await binding.backend.checksOf(OPERATOR, WHY, athleteId)

    const first = await raise(athleteId, 15)
    const second = await raise(athleteId, 15)

    expect(before?.coach).toMatchObject({ outcome: 'fail' })
    expect(first).toMatchObject({
      outcome: 'raised',
      checks: {
        coach: { outcome: 'pass', capMicros: HIGHEST_SPEND_CAP, resetsOn },
      },
    })
    expect(second).toMatchObject({ outcome: 'raised already' })
    expect(await raisesOf(athleteId)).toEqual([15])
    expect([
      await capOf('user_raised', monthAhead(0)),
      await capOf('user_raised', monthAhead(1)),
      await capOf('user_not_raised', monthAhead(0)),
    ]).toEqual([HIGHEST_SPEND_CAP, SPEND_CAP, SPEND_CAP])
    const lines = await asOwner(
      ownerUrl,
      `select operator, reason from console.audit_lines where athlete_id = $1 and action = 'asked_to_raise_spend_cap'`,
      [athleteId]
    )
    expect(lines).toEqual(
      [1, 2].map(() => ({ operator: OPERATOR, reason: WHY.reason }))
    )
    const updateFor = async (userId: string) =>
      (await (
        await importing(environment, clerk).as(
          userId,
          '/v1/updates?coachTurns=1'
        )
      ).json()) as UpdatePage
    expect(
      Date.parse((await updateFor('user_raised')).coachLimitRaisedAt ?? '')
    ).toBeGreaterThanOrEqual(now.getTime() - 60_000)
    expect((await updateFor('user_not_raised')).coachLimitRaisedAt).toBeNull()
  })

  it('is refused above $15, below what they have, for a month that is over, and for a Synthetic or an erased Athlete', async () => {
    const athleteId = await newAthlete('user_refused')
    const synthetic = await newSynthetic()
    await raise(athleteId, 13)

    expect(await raise(athleteId, 16)).toMatchObject({
      outcome: 'out of range',
    })
    expect(await raise(athleteId, 10)).toMatchObject({
      outcome: 'out of range',
    })
    expect(await raise(athleteId, 12)).toMatchObject({
      outcome: 'below their cap',
    })
    expect(await raise(athleteId, 14, dayOf(monthAhead(0)))).toMatchObject({
      outcome: 'month over',
    })
    expect(await raise(synthetic, 14)).toEqual({ outcome: 'synthetic' })
    expect(await raise(uuidv7(), 14)).toBeNull()
    expect(await raisesOf(athleteId)).toEqual([13])
    expect(await raisesOf(synthetic)).toEqual([])
  })

  it('leaves the higher of two raised at once', async () => {
    const athleteId = await newAthlete('user_raised_twice')

    await raise(athleteId, 14)
    // The lower one's transaction read the cap before the higher one was there, so nothing refused it.
    await support.lookAt({ athleteId }, ({ tx }) =>
      tx.execute(
        sql`insert into coaching.spend_cap_raises (athlete_id, month, cap_micros)
            values (${athleteId}, ${dayOf(monthAhead(0))}, ${12 * DOLLAR})`
      )
    )

    expect(await capOf('user_raised_twice', monthAhead(0))).toBe(14 * DOLLAR)
  })
})

describe('the database, whatever the console asks', () => {
  it('refuses a cap above $15, another month, another Athlete, a Synthetic one, and any change to a raise', async () => {
    const athleteId = await newAthlete('user_bounded')
    const other = await newAthlete('user_other')
    const synthetic = await newSynthetic()
    const month = dayOf(monthAhead(0))
    await raise(athleteId, 12)
    const codeOf = async (looked: string, statement: string) =>
      support
        .lookAt({ athleteId: looked }, ({ tx }) =>
          tx.execute(sql.raw(statement))
        )
        .then(
          () => 'done',
          (error: Error) => Reflect.get(error.cause ?? error, 'code')
        )
    const add = (looked: string, row: string) =>
      codeOf(
        looked,
        `insert into coaching.spend_cap_raises (athlete_id, month, cap_micros) values (${row})`
      )

    const refusals = [
      await add(athleteId, `'${athleteId}', '${month}', 15000001`),
      await add(athleteId, `'${athleteId}', '${resetsOn}', 14000000`),
      await add(athleteId, `'${other}', '${month}', 14000000`),
      await add(synthetic, `'${synthetic}', '${month}', 14000000`),
      await codeOf(
        athleteId,
        'update coaching.spend_cap_raises set cap_micros = 15000000'
      ),
      await codeOf(athleteId, 'delete from coaching.spend_cap_raises'),
    ]
    const allowed = await add(athleteId, `'${athleteId}', '${month}', 14000000`)

    expect(refusals).toEqual([
      '23514',
      '42501',
      '42501',
      '42501',
      '42501',
      '42501',
    ])
    expect(allowed).toBe('done')
  })
})
