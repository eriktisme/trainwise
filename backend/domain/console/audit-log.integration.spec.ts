import { startTestEnvironment } from '@evandam93/dev-env'
import type { AuditFilter, AuditWhy } from '@repo/contracts'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { serviceBinding } from '@/tests/service-binding'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

const OPERATOR = 'owner@example.com'
const WHY: AuditWhy = { reason: 'answering_ticket', ticketNumber: 12 }

let ownerUrl: string
let consoleUrl: string
let api: Connection
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: ['console'],
  })
  const database = await migratedDatabase(environment)
  ;({ ownerUrl, consoleUrl } = database)
  api = await connect(database.workerUrl)
  binding = await serviceBinding('Console')
})

afterAll(async () => {
  await binding.dispose()
  await api.close()
})

const signUp = (userId: string): Promise<string> =>
  api.asUser(userId, async (user) => (await signIn(user)).athleteId)

// Awaited here, since the binding's own promise is not one Vitest can wait to reject.
const open = async (athleteId: string, why = WHY) =>
  await binding.backend.athlete(OPERATOR, why, athleteId)

const linesOf = (athleteId: string) =>
  asOwner(
    ownerUrl,
    `select operator, action, reason, ticket_number, erased from console.audit_lines
     where athlete_id = $1 order by id`,
    [athleteId]
  )

const LINE = {
  operator: OPERATOR,
  action: 'opened_athlete',
  reason: 'answering_ticket',
  ticket_number: 12,
  erased: false,
}

describe("opening an Athlete's page", () => {
  it('shows the Athlete and writes one line, and the Audit tab lists it under its own', async () => {
    const athleteId = await signUp('user_opened')

    const opened = await open(athleteId)
    const lines = await linesOf(athleteId)
    const tab = await binding.backend.auditLinesOf(OPERATOR, WHY, athleteId)

    expect(opened?.athlete).toMatchObject({ id: athleteId, synthetic: false })
    expect(lines).toEqual([LINE])
    expect(tab?.lines.map(({ action }) => action)).toEqual([
      'opened_audit_tab',
      'opened_athlete',
    ])
  })

  it('shows nothing when its line cannot be written, and writes none when nothing is shown', async () => {
    const athleteId = await signUp('user_unwritten')
    const offTheList = {
      reason: 'jan@example.com wrote',
    } as unknown as AuditWhy

    await expect(open(athleteId, offTheList)).rejects.toThrow()
    // Without the first the line cannot be written; without the second the read after it fails, and takes the line along.
    for (const privilege of [
      'insert (operator, athlete_id, action, reason, ticket_number) on console.audit_lines',
      'select (synthetic) on athletes.athletes',
    ]) {
      await asOwner(ownerUrl, `revoke ${privilege} from trainwise_console`)
      try {
        await expect(open(athleteId)).rejects.toThrow()
      } finally {
        await asOwner(ownerUrl, `grant ${privilege} to trainwise_console`)
      }
    }

    expect(await linesOf(athleteId)).toEqual([])
    expect(await open('0197f0a0-0000-7000-8000-000000000000')).toBeNull()
  })
})

describe('the audit log', () => {
  it("is everyone's, filtered by operator, action and day", async () => {
    const athleteId = await signUp('user_filtered')
    await binding.backend.athlete('second@example.com', WHY, athleteId)
    await asOwner(
      ownerUrl,
      `insert into console.audit_lines (operator, at, action, reason)
       values ('second@example.com', '2026-01-05T23:59:59Z', 'searched', 'incident')`
    )
    const found = async (filter: AuditFilter) =>
      (
        await binding.backend.auditLog(OPERATOR, {
          operator: 'second@example.com',
          ...filter,
        })
      ).lines.map(({ action }) => action)

    expect(await found({})).toEqual(['searched', 'opened_athlete'])
    expect(await found({ action: 'searched' })).toEqual(['searched'])
    expect(await found({ from: '2026-01-05', until: '2026-01-05' })).toEqual([
      'searched',
    ])
    expect(await found({ from: '2026-01-06' })).toEqual(['opened_athlete'])
    expect(await found({ operator: 'no-one@example.com' })).toEqual([])
  })

  it('cannot be changed by the console, nor name an Athlete it is not looking at', async () => {
    const athleteId = await signUp('user_untouchable')
    await open(athleteId)
    const client = new Client({ connectionString: consoleUrl })
    await client.connect()
    const refusal = (query: string) =>
      client.query(query).then(
        () => 'not refused',
        (error: unknown) => Reflect.get(error as object, 'code')
      )
    try {
      for (const query of [
        `update console.audit_lines set reason = 'incident'`,
        'delete from console.audit_lines',
        'truncate console.audit_lines',
        `insert into console.audit_lines (operator, athlete_id, action, reason) values ('x@example.com', '${athleteId}', 'opened_athlete', 'incident')`,
        `insert into console.audit_lines (operator, at, action, reason) values ('x@example.com', '2026-01-01', 'searched', 'incident')`,
      ])
        expect([query, await refusal(query)]).toEqual([query, '42501'])
    } finally {
      await client.end()
    }
    expect(await linesOf(athleteId)).toEqual([LINE])
  })
})
