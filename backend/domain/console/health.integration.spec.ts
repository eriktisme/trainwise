import { startTestEnvironment } from '@evandam93/dev-env'
import type { HealthWhy } from '@repo/contracts'
import { sql } from 'drizzle-orm'
import { Client } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  connect,
  type Connection,
  type ConsoleConnection,
  type HealthConnection,
} from '@/domain/db/connection'
import { serviceBinding } from '@/tests/service-binding'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { readHealthData } from '.'

const OPERATOR = 'owner@example.com'
const WHY: HealthWhy = { reason: 'answering_ticket', ticketNumber: 12 }

let ownerUrl: string
let healthUrl: string
let api: Connection
let health: HealthConnection
let ordinary: ConsoleConnection
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: ['console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  healthUrl = database.consoleHealthUrl
  api = await connect(database.workerUrl)
  health = await connect(healthUrl, { login: 'console-health' })
  ordinary = await connect(database.consoleUrl, { login: 'console' })
  binding = await serviceBinding('Console')
})

afterAll(async () => {
  await binding.dispose()
  await ordinary.close()
  await health.close()
  await api.close()
})

const ILLNESS = {
  type: 'illness',
  startsOn: '2026-12-20',
  endsOn: null,
  restriction: 'easy-only',
}

/** Signs up an Athlete who is ill. */
const signUp = async (userId: string): Promise<string> => {
  const athleteId = await api.asUser(
    userId,
    async (user) => (await signIn(user)).athleteId
  )
  await asOwner(
    ownerUrl,
    `insert into athletes.interruptions (id, athlete_id, type, starts_on, restriction) values ($1, $2, 'illness', '2026-12-20', 'easy-only')`,
    [uuidv7(), athleteId]
  )
  return athleteId
}

// Awaited here, since the binding's own promise is not one Vitest can wait to reject.
const open = async (athleteId: string, operator = OPERATOR) =>
  await binding.backend.openHealthData(operator, WHY, athleteId)

const read = async (athleteId: string, operator = OPERATOR) =>
  await binding.backend.healthDataOf(operator, athleteId)

/** The test's clock. The database keeps the time, so it moves every opening back rather than now on. */
const pass = (seconds: number) =>
  asOwner(
    ownerUrl,
    `update console.audit_lines set at = at - make_interval(secs => $1)`,
    [seconds]
  )

const linesOf = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'select operator, action, reason, ticket_number from console.audit_lines where athlete_id = $1 order by id',
    [athleteId]
  )

/** What Postgres answers this login's own SQL, whatever the Worker's code would do: rows, or why it refused. */
const asHealthLogin = async (
  named: { readonly athleteId: string; readonly operator?: string },
  ...statements: readonly string[]
): Promise<unknown[]> => {
  const client = new Client({ connectionString: healthUrl })
  await client.connect()
  try {
    await client.query(
      `select set_config('app.console_athlete_id', $1, false), set_config('app.console_operator', $2, false)`,
      [named.athleteId, named.operator ?? OPERATOR]
    )
    const answers: unknown[] = []
    for (const statement of statements)
      answers.push(
        await client.query(statement).then(
          ({ rowCount }) => rowCount,
          (error: unknown) => Reflect.get(error as object, 'code')
        )
      )
    return answers
  } finally {
    await client.end()
  }
}

const UNFILTERED = 'select type from athletes.interruptions'

describe("an Athlete's health data", () => {
  it('is refused until opened, read for 15 minutes, and refused again, each read with its own line', async () => {
    const athleteId = await signUp('user_gate')
    const before = await read(athleteId)
    const opened = await open(athleteId)
    const first = await read(athleteId)
    await pass(14 * 60 + 50)
    const last = await read(athleteId)
    await pass(10)
    const after = await read(athleteId)

    expect([before, opened, after]).toEqual([null, true, null])
    expect(first?.timeOff.rows).toEqual([ILLNESS])
    expect(first?.secondsLeft).toBeGreaterThan(890)
    expect(last?.timeOff).toEqual(first?.timeOff)
    expect(last?.secondsLeft).toBeLessThanOrEqual(10)
    const line = {
      operator: OPERATOR,
      reason: 'answering_ticket',
      ticket_number: 12,
    }
    expect(await linesOf(athleteId)).toEqual([
      { ...line, action: 'opened_health_data' },
      { ...line, action: 'read_health_data' },
      { ...line, action: 'read_health_data' },
    ])
    expect(await asHealthLogin({ athleteId }, UNFILTERED)).toEqual([0])
  })

  it('opens for one operator and one Athlete, and nobody without a ticket', async () => {
    const athleteId = await signUp('user_opened')
    const other = await signUp('user_other')
    await open(athleteId)

    expect(await read(athleteId, 'second@example.com')).toBeNull()
    expect(await read(other)).toBeNull()
    expect(await asHealthLogin({ athleteId }, UNFILTERED)).toEqual([1])
    expect(await asHealthLogin({ athleteId: other }, UNFILTERED)).toEqual([0])
    expect(
      await asHealthLogin({ athleteId, operator: '' }, UNFILTERED)
    ).toEqual([0])
    for (const why of [`'incident', null`, `'incident', 0`, `'curious', 12`])
      await expect(
        asOwner(
          ownerUrl,
          `insert into console.audit_lines (operator, athlete_id, action, reason, ticket_number) values ('${OPERATOR}', '${other}', 'opened_health_data', ${why})`
        )
      ).rejects.toMatchObject({ code: '23514' })
    expect(await open(uuidv7())).toBe(false)
  })

  it('cannot be opened, or kept open, by the login that reads it', async () => {
    const athleteId = await signUp('user_locked')
    const line = (action: string, columns = '', values = '') =>
      `insert into console.audit_lines (operator, athlete_id, action, reason, ticket_number${columns})
       values ('${OPERATOR}', '${athleteId}', '${action}', 'incident', 1${values})`
    const tries = [
      line('opened_health_data'),
      line('read_health_data', ', at', ', now()'),
      `update console.audit_lines set at = now()`,
      `set role trainwise_console`,
    ]
    const refused = tries.map(() => '42501')

    expect(
      await asHealthLogin({ athleteId }, ...tries, line('read_health_data'))
    ).toEqual([...refused, '42501'])
    await open(athleteId)
    expect(await asHealthLogin({ athleteId }, ...tries)).toEqual(refused)
  })

  it('closes early for the operator who opened it, until they open it again', async () => {
    const athleteId = await signUp('user_closed')
    const second = 'second@example.com'
    const close = async () =>
      await binding.backend.closeHealthData(OPERATOR, athleteId)
    // As two tabs would, so one closing has two openings to end.
    await open(athleteId)
    await open(athleteId)
    await open(athleteId, second)

    // A read that is still running when the closing lands answers nothing.
    const running = await health.whileOpen(
      { athleteId, operator: OPERATOR },
      close
    )
    // Whatever the times say: all at one time, and a closing that looks older than any opening still in time.
    const refused: unknown[] = [await read(athleteId)]
    for (const at of [
      `now()`,
      `now() - case action when 'closed_health_data' then interval '16 minutes' else '0' end`,
    ]) {
      await asOwner(
        ownerUrl,
        `update console.audit_lines set at = ${at} where athlete_id = $1`,
        [athleteId]
      )
      refused.push(await read(athleteId))
    }
    await close()

    expect([running, ...refused]).toEqual([undefined, null, null, null])
    expect(await asHealthLogin({ athleteId }, UNFILTERED)).toEqual([0])
    expect(await read(athleteId, second)).not.toBeNull()
    expect(
      (await linesOf(athleteId)).filter(
        ({ action }) => action === 'closed_health_data'
      )
    ).toEqual([
      {
        operator: OPERATOR,
        action: 'closed_health_data',
        reason: 'answering_ticket',
        ticket_number: 12,
      },
    ])
    await open(athleteId)
    expect(await read(athleteId)).not.toBeNull()
  })

  it('answers a read that a closing overtakes as closed, and still fails on a missing grant', async () => {
    const athleteId = await signUp('user_overtaken')
    await open(athleteId)
    const owner = new Client({ connectionString: ownerUrl })
    await owner.connect()
    try {
      // Holds the read's own line back, after it found the opening and before it is judged.
      await owner.query('begin; lock table console.audit_lines in share mode')
      const overtaken = readHealthData(health, OPERATOR, athleteId)
      await expect
        .poll(async () => {
          const { rowCount } = await owner.query(
            `select from pg_locks where relation = 'console.audit_lines'::regclass and not granted`
          )
          return rowCount
        })
        .toBe(1)
      await owner.query(
        `insert into console.audit_lines (operator, athlete_id, action, reason) values ('${OPERATOR}', '${athleteId}', 'closed_health_data', 'incident'); commit`
      )
      expect(await overtaken).toBeNull()

      await open(athleteId)
      const grant = `insert (operator, athlete_id, action, reason, ticket_number) on console.audit_lines`
      await owner.query(`revoke ${grant} from trainwise_console_health`)
      await expect(
        readHealthData(health, OPERATOR, athleteId)
      ).rejects.toMatchObject({ cause: { code: '42501' } })
      await owner.query(`grant ${grant} to trainwise_console_health`)
    } finally {
      await owner.end()
    }
  })

  it('is closed by no login for an operator it was not given', async () => {
    const athleteId = await signUp('user_other_closes')
    await open(athleteId)
    const line = `insert into console.audit_lines (operator, athlete_id, action, reason, ticket_number)
      values ('${OPERATOR}', '${athleteId}', 'closed_health_data', 'incident', 1)`

    expect(
      await asHealthLogin({ athleteId, operator: 'second@example.com' }, line)
    ).toEqual(['42501'])
    await expect(
      ordinary.lookAt({ athleteId }, ({ tx }) => tx.execute(sql.raw(line)))
    ).rejects.toMatchObject({ cause: { code: '42501' } })
    expect(await read(athleteId)).not.toBeNull()
  })

  it('is not answered in part when the time runs out during a read, nor to a transaction held open', async () => {
    const athleteId = await signUp('user_midway')
    await open(athleteId)

    const seen: number[] = []
    const answered = await health.whileOpen(
      { athleteId, operator: OPERATOR },
      async ({ tx }) => {
        const rows = async () =>
          (await tx.execute<{ type: string }>(sql.raw(UNFILTERED))).rows.length
        seen.push(await rows())
        // Closes 0.2 s after it opened, so only the real clock moving on closes it, never the time this transaction began.
        await pass(15 * 60 - 0.2)
        await tx.execute(sql`select pg_sleep(0.3)`)
        seen.push(await rows())
        return 'part of it'
      }
    )

    expect(seen).toEqual([1, 0])
    expect(answered).toBeUndefined()
  })

  it('holds judgements, answers, loads and reasons, without a measure, an ID or a word of the Athlete', async () => {
    const athleteId = await signUp('user_whole')
    const [version, pain] = [uuidv7(), uuidv7()]
    // The plan starts on the Tuesday, so what was done on the Monday is no share of it.
    const strength = `"kind": "strength", "sport": "strength", "minutes": 60, "exercises": [], "reasons": [{"code": "exercise-liked", "params": {"title": "Knee rehab"}}]`
    const days = `"startsOn": "2026-12-22", "endsOn": "2026-12-27"`
    await asOwner(
      ownerUrl,
      `with
       judged as (insert into wellness.readiness (athlete_id, day, engine_version, engine_input, engine_input_hash, worked_out_at, readiness)
         values ('${athleteId}', '2026-12-21', '1.0.0', '{"hrv": 23.5}', 'hash', now(),
           '{"judgement": "easy-only", "reasons": [{"code": "off", "params": {"part": "hrv", "position": "below"}}], "parts": [{"part": "hrv", "value": 23.5}]}')),
       asked as (insert into wellness.check_ins (athlete_id, day, questions, doubts, answers, engine_version, decided_at)
         values ('${athleteId}', '2026-12-21', '["energy", "soreness"]', '[]', '[{"question": "energy", "answer": "worse", "answeredAt": "07:00"}]', '1.0.0', now()),
           ('${athleteId}', '2026-12-20', '[]', '[]', '[]', '1.0.0', now())),
       away as (insert into athletes.interruptions (id, athlete_id, type, starts_on, ends_on)
         values ('${uuidv7()}', '${athleteId}', 'holiday', '2026-12-24', '2026-12-26')),
       planned as (insert into planning.season_plan_versions (id, athlete_id, engine_version, engine_input, drafted_at, plan)
         values ('${version}', '${athleteId}', '1.0.0', '{}', '2026-12-20T10:00:00Z',
           '{${days}, "phases": [{${days}, "weeks": [{"workouts": [{"date": "2026-12-22", "trainingLoad": 50, ${strength}}, {"date": "2026-12-24", "trainingLoad": 30, ${strength}}]}]}],
             "tradeOffs": [{"code": "until-cleared", "params": {"interruption": "${pain}", "from": "2026-12-20"}}]}')),
       accepted as (insert into planning.season_plan_approvals (version_id, athlete_id) values ('${version}', '${athleteId}')),
       proposed as (insert into planning.proposals (id, athlete_id, drafted_against_id, engine_version, engine_input, changes, drafted_at, reasons)
         values ('${uuidv7()}', '${athleteId}', '${version}', '1.0.0', '{}', '[]', '2026-12-21T10:00:00Z',
           '[{"code": "pain-eased", "params": {"pain": "${pain}", "area": "knee", "restriction": "no-running", "until": "2026-12-26", "note": "it clicks"}}]'))
       insert into training.activities (id, athlete_id, sport, name, started_at, started_on, duration_seconds, training_load)
         values ('${uuidv7()}', '${athleteId}', 'cycling', 'Knee still sore', '2026-12-21T10:00:00Z', '2026-12-21', 3600, 99),
           ('${uuidv7()}', '${athleteId}', 'cycling', 'Knee still sore', '2026-12-22T10:00:00Z', '2026-12-22', 3600, 40)`
    )
    await open(athleteId)

    const now = new Date('2026-12-23T12:00:00Z')
    const data = await readHealthData(health, OPERATOR, athleteId, now)

    const only = (row: unknown) => ({ rows: [row], more: false })
    expect(data).toEqual({
      secondsLeft: expect.any(Number),
      readiness: only({
        day: '2026-12-21',
        judgement: 'easy-only',
        reasons: ['Heart rate variability below their usual'],
      }),
      checkIns: only({
        day: '2026-12-21',
        answers: [
          { question: 'energy', answer: 'worse' },
          { question: 'soreness', answer: null },
        ],
      }),
      timeOff: only(ILLNESS),
      week: {
        startsOn: '2026-12-21',
        endsOn: '2026-12-27',
        daysCovered: 6,
        plannedLoad: 80,
        doneLoad: 40,
      },
      versions: only({
        draftedAt: '2026-12-20T10:00:00.000Z',
        reasons: [
          'Nothing planned from 20 December 2026 until they end their time off',
        ],
      }),
      proposals: only({
        draftedAt: '2026-12-21T10:00:00.000Z',
        reasons: ['Pain in their knee, so no running until 26 December 2026'],
      }),
    })
  })
})
