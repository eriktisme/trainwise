import { startTestEnvironment } from '@evandam93/dev-env'
import type { HealthWhy } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  openAthlete,
  openAuditTab,
  openHealthData,
  readHealthData,
  recordAudit,
} from '@/domain/console'
import {
  connect,
  type ConsoleConnection,
  type HealthConnection,
} from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { NO_LAUNCH } from '@/tests/launch'
import { asOwner, waitForRows } from '@/tests/jobs'

const OPERATOR = 'owner@example.com'
const WHY: HealthWhy = { reason: 'answering_ticket', ticketNumber: 12 }

const clerk = await localClerk()
let ownerUrl: string
let connection: ConsoleConnection
let health: HealthConnection
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  connection = await connect(database.consoleUrl, { login: 'console' })
  health = await connect(database.consoleHealthUrl, { login: 'console-health' })
  athletes = importing(environment, clerk)
})

afterAll(async () => {
  await health.close()
  await connection.close()
})

const signUp = async (userId: string): Promise<string> => {
  await athletes.as(userId, '/v1/me')
  const [row] = await asOwner(
    ownerUrl,
    'select id from athletes.athletes where user_id = $1',
    [userId]
  )
  return String(row?.id)
}

const open = (athleteId: string) =>
  openAthlete(connection, OPERATOR, WHY, athleteId, NO_LAUNCH, () => {})

const erase = async (userId: string) =>
  (await athletes.as(userId, '/v1/me', { method: 'DELETE' })).status

const linesOf = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select id, erased from console.audit_lines where athlete_id = $1 order by id',
    [athleteId]
  )

/** Every table with a row holding this text in any column. */
const naming = (text: string) =>
  asOwner(
    ownerUrl,
    `select c.oid::regclass::text as table from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and n.nspname not in ('pg_catalog', 'information_schema')
       and query_to_xml(
         format('select 1 from %s t where t::text like %L limit 1', c.oid::regclass, '%' || $1 || '%'),
         false, false, ''
       )::text like '%<row>%'`,
    [text]
  )

describe('erasing an Athlete an operator looked at', () => {
  it('leaves their lines under one random ID and nothing else that names them, also after a failed try', async () => {
    const erased = await signUp('user_erased')
    const kept = await signUp('user_kept')
    await open(erased)
    await openAuditTab(connection, OPERATOR, WHY, erased)
    await openHealthData(connection, OPERATOR, WHY, erased)
    const whileOpen = await readHealthData(health, OPERATOR, erased)
    await open(kept)
    const lines = await linesOf(erased)
    // The Athlete's own row goes last, so this fails once the lines have moved.
    await asOwner(
      ownerUrl,
      'revoke delete on athletes.athletes from trainwise_erasure'
    )
    const failed = await erase('user_erased')
    const between = await linesOf(erased)
    await asOwner(
      ownerUrl,
      'grant delete on athletes.athletes to trainwise_erasure'
    )

    const named = await naming(erased)
    const finished = await erase('user_erased')

    expect(failed).toBeGreaterThanOrEqual(500)
    expect(lines).toHaveLength(4)
    expect(between).toEqual(lines)
    expect(finished).toBe(200)
    expect(named).toContainEqual({ table: 'console.audit_lines' })
    expect(await naming(erased)).toEqual([])
    const after = await asOwner(
      ownerUrl,
      'select athlete_id, erased from console.audit_lines where id = any($1)',
      [lines.map(({ id }) => id)]
    )
    expect(after.every((line) => line.erased)).toBe(true)
    expect(new Set(after.map((line) => line.athlete_id)).size).toBe(1)
    expect(whileOpen).not.toBeNull()
    expect(await readHealthData(health, OPERATOR, erased)).toBeNull()
    expect(await linesOf(kept)).toMatchObject([{ erased: false }])
  })

  it('waits for a look already open, so its line cannot keep the real ID, and lets none start after', async () => {
    const athleteId = await signUp('user_mid_look')
    let finish = () => {}
    const holding = new Promise<void>((resolve) => (finish = resolve))
    const looking = connection.lookAt({ athleteId }, async ({ tx }) => {
      await holding
      await recordAudit(tx, {
        ...WHY,
        operator: OPERATOR,
        action: 'opened_athlete',
        athleteId,
      })
    })
    const erasing = erase('user_mid_look')
    await waitForRows(
      ownerUrl,
      `select 1 from pg_locks where locktype = 'advisory' and not granted`,
      (rows) => rows.length > 0
    )
    finish()
    await looking

    expect(await erasing).toBe(200)
    expect(await open(athleteId)).toBeNull()
    expect(await naming(athleteId)).toEqual([])
  })
})
