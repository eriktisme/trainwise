import { sql } from 'drizzle-orm'

import { type Named, probe, type Transaction } from '@/domain/db/connection'

/** A connection the check opens as a request does, and closes again. */
interface Probed {
  readonly [probe]: <T>(
    who: Named | undefined,
    work: (tx: Transaction) => Promise<T>
  ) => Promise<T>
  readonly close: () => Promise<void>
}

export interface ProbedLogin {
  readonly login: string
  readonly open: () => Promise<Probed>
  /** False for the health data login, which must see nothing of an Athlete no operator has opened. */
  readonly seesTheNamed: boolean
}

/** What one login showed, in counts alone, since whoever runs the check reads this. */
export interface LoginReport {
  readonly login: string
  readonly verdict: Verdict
  /** The tables with Athletes' rows it may read, each counted in every transaction. */
  readonly tables: number
  readonly transactions: number
  /** Of those, how many failed, rolled back or lost their connection half way. */
  readonly cutShort: number
  /** Of those, how many named no one. */
  readonly namingNoOne: number
  readonly mostAtOnce: number
  /** Postgres connections that served more than one Athlete. */
  readonly sharedConnections: number
  /** Rows seen that were not the named Athlete's. */
  readonly rowsOfOthers: number
  /** Transactions that began with someone already named. */
  readonly namesLeftBehind: number
  /** Transactions that did not find the Athlete they named. */
  readonly namedNotFound: number
}

export type Verdict = 'pass' | 'fail' | 'not enough to tell'

export interface IsolationReport {
  readonly verdict: Verdict
  readonly athletes: number
  readonly logins: readonly LoginReport[]
}

/** The most Athletes one check names. */
export const MOST_ATHLETES = 8
// Fewer than the 5 connections the smallest Hyperdrive pool holds, so a request always finds one.
const LANES = 4
const ROUNDS = 4
// A lane never holds its transaction open longer than this for the others to join.
const LONGEST_WAIT_MS = 1000
const QUERY_TIMEOUT_MS = 5000

const ENDINGS = [
  'commits',
  'fails in Postgres',
  'rolls back',
  'loses its connection',
] as const
type Ending = (typeof ENDINGS)[number]

class CutShort extends Error {
  override readonly name = 'CutShort'
}

/** Holds each lane until all have arrived, or the longest wait is over. */
const meeting = (lanes: number) => {
  let arrived = 0
  let open = () => {}
  const everyone = new Promise<void>((resolve) => {
    open = resolve
  })
  return async (): Promise<void> => {
    arrived += 1
    if (arrived === lanes) open()
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, LONGEST_WAIT_MS)
    })
    await Promise.race([everyone, late])
    clearTimeout(timer)
  }
}

// Read from the catalogue, so a table added later is counted too. The audit log records operators, and the console may read all of it.
const tablesOf = async (tx: Transaction) => {
  const { rows } = await tx.execute<{ table: string; column: string }>(sql`
    select format('%I.%I', n.nspname, c.relname) as table, a.attname as column
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p')
      and n.nspname not in ('console', 'pg_catalog', 'information_schema')
      and (a.attname = 'athlete_id' or (n.nspname, c.relname, a.attname) = ('athletes', 'athletes', 'id'))
      and has_schema_privilege(n.oid, 'usage')
      and has_column_privilege(c.oid, a.attnum, 'select')
    order by 1
  `)
  return rows
}

type Tables = Awaited<ReturnType<typeof tablesOf>>

// No table is filtered by Athlete, so only row-level security keeps a row out; the counting is Postgres's, so no row leaves it.
const rowsSeen = async (
  tx: Transaction,
  tables: Tables,
  named: string | null
): Promise<{ readonly own: number; readonly others: number }> => {
  const counts = tables.map(
    ({ table, column }) =>
      sql`select count(*) filter (where ${sql.identifier(column)} = ${named}::uuid) as own, count(*) filter (where ${sql.identifier(column)} is distinct from ${named}::uuid) as others from ${sql.raw(table)}`
  )
  const { rows } = await tx.execute<{ own: number; others: number }>(
    sql`select sum(own)::int as own, sum(others)::int as others from (${sql.join(counts, sql` union all `)}) seen`
  )
  const [seen] = rows
  if (seen === undefined) throw new Error('Postgres counted nothing.')
  return seen
}

const checkLogin = async (
  { login, open, seesTheNamed }: ProbedLogin,
  athletes: readonly Named[]
): Promise<LoginReport> => {
  const first = await open()
  const tables = await first[probe](undefined, tablesOf).finally(first.close)
  if (tables.length === 0) throw new Error(`${login} may read no table.`)

  const seen = {
    transactions: 0,
    cutShort: 0,
    namingNoOne: 0,
    mostAtOnce: 0,
    rowsOfOthers: 0,
    namesLeftBehind: 0,
    namedNotFound: 0,
  }
  const athletesOf = new Map<number, Set<string>>()
  let running = 0

  const run = async (
    connection: Probed,
    who: Named | undefined,
    meet: () => Promise<void>,
    ending: Ending = 'commits'
  ): Promise<void> => {
    let cutShort = false
    try {
      await connection[probe](who, async (tx) => {
        running += 1
        try {
          const { rows } = await tx.execute<{ pid: number; named: string }>(sql`
            select pg_backend_pid() as pid,
              set_config('transaction_read_only', 'on', true),
              set_config('statement_timeout', ${String(QUERY_TIMEOUT_MS)}, true),
              concat(current_setting('app.user_id', true), current_setting('app.console_athlete_id', true), current_setting('app.console_user_id', true), current_setting('app.console_operator', true)) as named
          `)
          const [began] = rows
          if (began === undefined) throw new Error('Postgres did not answer.')
          seen.transactions += 1
          if (who === undefined) {
            seen.namingNoOne += 1
            if (began.named !== '') seen.namesLeftBehind += 1
          } else
            athletesOf.set(
              began.pid,
              (athletesOf.get(began.pid) ?? new Set()).add(who.athleteId)
            )
          await meet()
          seen.mostAtOnce = Math.max(seen.mostAtOnce, running)
          const { own, others } = await rowsSeen(
            tx,
            tables,
            who?.athleteId ?? null
          )
          seen.rowsOfOthers += seesTheNamed ? others : own + others
          if (seesTheNamed && who !== undefined && own === 0)
            seen.namedNotFound += 1
          if (ending === 'commits') return
          cutShort = true
          seen.cutShort += 1
          if (ending === 'fails in Postgres')
            await tx.execute(sql`select 1 / 0`)
          if (ending === 'loses its connection') await connection.close()
          throw new CutShort()
        } finally {
          running -= 1
        }
      })
    } catch (error) {
      // However it ended, the check asked for it; anything earlier is a fault.
      if (!cutShort) throw error
    }
  }

  const lane = async (
    round: number,
    index: number,
    meet: readonly (() => Promise<void>)[]
  ): Promise<void> => {
    const [one, two, three, four] = meet
    if (!one || !two || !three || !four) throw new Error('No one to meet.')
    const athlete = (offset: number) =>
      athletes[(round + index + offset) % athletes.length]
    // The last ending would leave the lane no connection for its second half.
    const ending = ENDINGS[(round + index) % (ENDINGS.length - 1)]
    const lastEnding = ENDINGS[(round + index) % ENDINGS.length]
    const connection = await open()
    try {
      await run(connection, athlete(0), one, ending)
      await run(connection, undefined, two)
      await run(connection, athlete(1), three, lastEnding)
    } finally {
      await connection.close()
    }
    const next = await open()
    try {
      await run(next, undefined, four)
    } finally {
      await next.close()
    }
  }

  for (let round = 0; round < ROUNDS; round += 1) {
    const meet = [1, 2, 3, 4].map(() => meeting(LANES))
    const ended = await Promise.allSettled(
      Array.from({ length: LANES }, (_, index) => lane(round, index, meet))
    )
    for (const each of ended) if (each.status === 'rejected') throw each.reason
  }

  const sharedConnections = [...athletesOf.values()].filter(
    ({ size }) => size > 1
  ).length
  const verdict: Verdict =
    seen.rowsOfOthers > 0 || seen.namesLeftBehind > 0
      ? 'fail'
      : seen.namedNotFound > 0 || sharedConnections === 0 || seen.mostAtOnce < 2
        ? 'not enough to tell'
        : 'pass'
  return { login, verdict, tables: tables.length, ...seen, sharedConnections }
}

/**
 * Runs overlapping, read-only transactions for different Athletes on each
 * login, some cut short half way, with ones naming no one in between, and
 * counts every row any of them saw that it should not have.
 */
export const checkIsolation = async (
  athletes: readonly Named[],
  logins: readonly ProbedLogin[]
): Promise<IsolationReport> => {
  if (athletes.length < 2)
    return {
      verdict: 'not enough to tell',
      athletes: athletes.length,
      logins: [],
    }
  const reports: LoginReport[] = []
  // One login at a time, so the check never holds more than its few connections.
  for (const login of logins) reports.push(await checkLogin(login, athletes))
  const verdicts = reports.map(({ verdict }) => verdict)
  return {
    verdict: verdicts.includes('fail')
      ? 'fail'
      : verdicts.every((verdict) => verdict === 'pass')
        ? 'pass'
        : 'not enough to tell',
    athletes: athletes.length,
    logins: reports,
  }
}
