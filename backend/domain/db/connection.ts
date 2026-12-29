import { type SQL, sql } from 'drizzle-orm'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

type Database = NodePgDatabase

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

export interface UserScope {
  readonly tx: Transaction
  readonly userId: string
  readonly forAthlete: (athleteId: string) => AthleteScope
}

export interface AthleteScope {
  readonly tx: Transaction
  readonly athleteId: string
  /** Asks for the outbox to be relayed once this transaction commits; recordMessage calls it. */
  readonly relayAfterCommit: () => void
}

export interface ConnectOptions {
  /** Called once a transaction that asked for it has committed, and never inside one. */
  readonly relay?: () => void
  /**
   * `jobs` for the jobs Worker's login, which inherits nothing, so acting for
   * a User takes the API's role for its one transaction; `console` for the
   * support console's, which reads one Athlete at a time and holds no role;
   * `console-health` for its health data gate's, which reads only what is open;
   * `support` for the support Worker's, which stores email for one sender at a
   * time; `console-tickets` for the console's, which reads tickets alone.
   */
  readonly login?:
    | 'api'
    | 'jobs'
    | 'console'
    | 'console-health'
    | 'support'
    | 'console-tickets'
  /** Called for every statement sent to Postgres, so a request can say how many round trips it took. */
  readonly onStatement?: () => void
}

type AsUser = <T>(
  userId: string,
  work: (scope: UserScope) => Promise<T>
) => Promise<T>

/**
 * How a transaction for a User holds that User's advisory lock: every one
 * shares it, and erasing the account holds it alone, so an erasure waits for
 * the transactions already running and every later one sees it finished.
 */
export type UserLock = 'shared' | 'exclusive'

type ActForUser = <T>(
  userId: string,
  work: (scope: UserScope) => Promise<T>,
  lock?: UserLock
) => Promise<T>

/**
 * How the jobs login acts for a User, kept off its connection's own methods,
 * so a job acts for an Athlete only through athletes' asRealAthlete, which
 * never acts for a Synthetic one.
 */
export const actForUser: unique symbol = Symbol('act for user')

/** Whom one transaction of the isolation check names: a User for the API's login, an Athlete for the console's two. */
export interface Named {
  readonly userId: string
  readonly athleteId: string
}

type Probe = <T>(
  who: Named | undefined,
  work: (tx: Transaction) => Promise<T>
) => Promise<T>

/**
 * How the isolation check opens a transaction on a login that serves people,
 * named by the same first statement as a request's, or naming no one at all.
 * Kept off a connection's own methods, so nothing else reads this way.
 */
export const probe: unique symbol = Symbol('probe')

/** What either login's connection can do. */
export interface AnyConnection {
  readonly ping: () => Promise<void>
  /** For the jobs Worker's login, which holds nothing until a transaction takes the relay's role. */
  readonly asRelay: <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>
  /** For the jobs Worker's login: reads across real Athletes as trainwise_jobs, never Synthetic ones. */
  readonly acrossAthletes: <T>(
    work: (tx: Transaction) => Promise<T>
  ) => Promise<T>
  readonly close: () => Promise<void>
}

/** The API's login, which acts for the signed-in User. */
export interface Connection extends AnyConnection {
  readonly [probe]: Probe
  readonly asUser: AsUser
  /** For the waitlist: adds and removes season log addresses as trainwise_season_log, which reaches no Athlete's data. */
  readonly asSeasonLog: <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>
}

/** The jobs Worker's login. */
export interface JobsConnection extends AnyConnection {
  readonly [actForUser]: ActForUser
}

/** Who an operator looks at: an Athlete by ID, or by the User an email names at Clerk. */
export type Looked =
  | { readonly athleteId: string }
  | { readonly userId: string }

export interface ConsoleScope {
  readonly tx: Transaction
  readonly athleteId: string
}

/** The support console's login, trainwise_console. */
export interface ConsoleConnection {
  readonly [probe]: Probe
  readonly ping: () => Promise<void>
  readonly close: () => Promise<void>
  /** One transaction naming one Athlete; undefined when there is none. Synthetic Athletes are found too. */
  readonly lookAt: <T>(
    who: Looked,
    work: (scope: ConsoleScope) => Promise<T>
  ) => Promise<T | undefined>
  /** One transaction naming no Athlete, so every Athlete table reads empty. For audit lines. */
  readonly withoutAthlete: <T>(
    work: (tx: Transaction) => Promise<T>
  ) => Promise<T>
}

/** The health data gate's login, trainwise_console_health. */
export interface HealthConnection {
  readonly [probe]: Probe
  readonly ping: () => Promise<void>
  readonly close: () => Promise<void>
  /**
   * One transaction for an Athlete whose health data this operator has open;
   * undefined when they have not, or no longer once `work` is done, so what
   * it read as the time ran out, which may be part of it, is never answered.
   */
  readonly whileOpen: <T>(
    who: { readonly athleteId: string; readonly operator: string },
    work: (scope: ConsoleScope) => Promise<T>
  ) => Promise<T | undefined>
}

/** Who sent an email: the address it names, and the User Clerk has for it, which may be neither theirs nor there. */
export interface Sender {
  readonly address: string | null
  readonly userId: string | null
}

/** The support Worker's login, trainwise_support. */
export interface SupportConnection {
  readonly ping: () => Promise<void>
  readonly close: () => Promise<void>
  readonly forSender: <T>(
    sender: Sender,
    work: (tx: Transaction) => Promise<T>
  ) => Promise<T>
}

/** The login the console reads tickets with, trainwise_console_tickets. */
export interface TicketsConnection {
  readonly ping: () => Promise<void>
  readonly close: () => Promise<void>
  readonly transaction: <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>
}

// One statement, so one round trip; set_config is transaction-local, so it never reaches the next transaction on a pooled connection.
const nameForUser = (userId: string, lock: UserLock): SQL =>
  lock === 'exclusive'
    ? sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0)), set_config('app.user_id', ${userId}, true)`
    : sql`select pg_advisory_xact_lock_shared(hashtextextended(${userId}, 0)), set_config('app.user_id', ${userId}, true)`

// Every name is set every time, so one left on a pooled connection never stands.
const nameForConsole = (
  athleteId: string,
  userId: string,
  operator = ''
): SQL =>
  sql`select set_config('app.console_athlete_id', ${athleteId}, true), set_config('app.console_user_id', ${userId}, true), set_config('app.console_operator', ${operator}, true)`

// Shares the User's lock, as every transaction for them does, so no ticket is matched to an Athlete being erased.
const nameForSupport = ({ address, userId }: Sender): SQL =>
  sql`select pg_advisory_xact_lock_shared(hashtextextended(${userId ?? ''}, 0)), set_config('app.support_sender', ${address ?? ''}, true), set_config('app.support_user_id', ${userId ?? ''}, true)`

const isThere = async (tx: Transaction): Promise<boolean> => {
  const { rows } = await tx.execute<{ id: string }>(
    sql`select id from athletes.athletes`
  )
  return rows.length > 0
}

// Drizzle binds a query to its transaction when it is built, so every builder the transaction hands out is guarded too.
const guarded = <T extends object>(target: T, isOpen: () => boolean): T =>
  new Proxy(target, {
    get: (object, property) => {
      if (!isOpen()) {
        const ended = new Error('A transaction was used after it had ended.')
        // Awaiting a query made in the transaction rejects, as a promise would.
        if (property === 'then')
          return (
            onFulfilled?: (value: never) => unknown,
            onRejected?: (reason: unknown) => unknown
          ) => Promise.reject(ended).then(onFulfilled, onRejected)
        throw ended
      }
      const value: unknown = Reflect.get(object, property, object)
      if (typeof value !== 'function' || property === 'constructor')
        return value
      return (...args: unknown[]) => {
        const result: unknown = Reflect.apply(value, object, args)
        return typeof result === 'object' && result !== null
          ? guarded(result, isOpen)
          : result
      }
    },
  })

export function connect(
  url: string,
  options: ConnectOptions & { readonly login: 'jobs' }
): Promise<JobsConnection>
export function connect(
  url: string,
  options: ConnectOptions & { readonly login: 'console' }
): Promise<ConsoleConnection>
export function connect(
  url: string,
  options: ConnectOptions & { readonly login: 'console-health' }
): Promise<HealthConnection>
export function connect(
  url: string,
  options: ConnectOptions & { readonly login: 'support' }
): Promise<SupportConnection>
export function connect(
  url: string,
  options: ConnectOptions & { readonly login: 'console-tickets' }
): Promise<TicketsConnection>
export function connect(
  url: string,
  options?: ConnectOptions & { readonly login?: 'api' }
): Promise<Connection>
export async function connect(
  url: string,
  options: ConnectOptions = {}
): Promise<
  | Connection
  | JobsConnection
  | ConsoleConnection
  | HealthConnection
  | SupportConnection
  | TicketsConnection
> {
  const client = new Client({ connectionString: url })
  await client.connect()
  // Every statement, Drizzle's and the transaction's own begin and commit, goes through the client's query.
  const { onStatement } = options
  if (onStatement !== undefined) {
    const query = client.query.bind(client)
    client.query = ((...args: Parameters<typeof query>) => {
      onStatement()
      return query(...args)
    }) as typeof client.query
  }
  const db = drizzle({ client })
  let busy = false
  const inTransaction = async <T>(
    first: readonly SQL[],
    work: (tx: Transaction) => Promise<T>
  ): Promise<T> => {
    // Two calls at once would share one transaction.
    if (busy) throw new Error('A connection runs one transaction at a time.')
    busy = true
    let open = true
    try {
      return await db.transaction(async (raw) => {
        for (const statement of first) await raw.execute(statement)
        try {
          return await work(guarded(raw, () => open))
        } finally {
          open = false
        }
      })
    } finally {
      busy = false
    }
  }
  const asUser: ActForUser = async (userId, work, lock = 'shared') => {
    let relay = false
    const relayAfterCommit = () => {
      relay = true
    }
    const result = await inTransaction(
      [
        ...(options.login === 'jobs'
          ? [sql`set local role trainwise_api`]
          : []),
        nameForUser(userId, lock),
      ],
      (tx) =>
        work({
          tx,
          userId,
          forAthlete: (athleteId) => ({ tx, athleteId, relayAfterCommit }),
        })
    )
    if (relay) options.relay?.()
    return result
  }
  const ping = async (): Promise<void> => {
    await db.execute(sql`select 1`)
  }
  const close = () => client.end()
  const lookAt = <T>(
    who: Looked,
    work: (scope: ConsoleScope) => Promise<T>,
    operator?: string
  ): Promise<T | undefined> =>
    inTransaction(
      [
        'athleteId' in who
          ? nameForConsole(who.athleteId, '', operator)
          : nameForConsole('', who.userId, operator),
      ],
      async (tx) => {
        // Shares the User's lock, as every transaction for them does, so nothing about an Athlete is written once they are erased.
        const { rows } = await tx.execute<{ id: string }>(
          sql`select id, pg_advisory_xact_lock_shared(hashtextextended(user_id, 0)) from athletes.athletes`
        )
        const athleteId = rows[0]?.id
        if (athleteId === undefined) return undefined
        await tx.execute(nameForConsole(athleteId, '', operator))
        // Read again, since an erasure may have finished while this waited for the lock.
        return (await isThere(tx)) ? work({ tx, athleteId }) : undefined
      }
    )
  const probing =
    (name: (who: Named) => SQL): Probe =>
    (who, work) =>
      inTransaction(who === undefined ? [] : [name(who)], work)
  const probeOneAthlete = probing(({ athleteId }) =>
    nameForConsole(athleteId, '', 'isolation-check')
  )
  if (options.login === 'console')
    return {
      [probe]: probeOneAthlete,
      ping,
      close,
      lookAt: (who, work) => lookAt(who, work),
      withoutAthlete: (work) => inTransaction([nameForConsole('', '')], work),
    }
  if (options.login === 'console-health')
    return {
      [probe]: probeOneAthlete,
      ping,
      close,
      whileOpen: ({ athleteId, operator }, work) =>
        lookAt(
          { athleteId },
          async (scope) => {
            const read = await work(scope)
            // Its policies hide every row once the time is over rather than fail, which would read as an Athlete with nothing to show.
            return (await isThere(scope.tx)) ? read : undefined
          },
          operator
        ),
    }
  if (options.login === 'support')
    return {
      ping,
      close,
      forSender: (sender, work) =>
        inTransaction([nameForSupport(sender)], work),
    }
  if (options.login === 'console-tickets')
    return { ping, close, transaction: (work) => inTransaction([], work) }
  const shared: AnyConnection = {
    ping,
    asRelay: (work) =>
      inTransaction([sql`set local role trainwise_relay`], work),
    acrossAthletes: (work) =>
      inTransaction([sql`set local role trainwise_jobs`], work),
    close,
  }
  return options.login === 'jobs'
    ? { ...shared, [actForUser]: asUser }
    : {
        ...shared,
        [probe]: probing(({ userId }) => nameForUser(userId, 'shared')),
        asUser: (userId, work) => asUser(userId, work),
        asSeasonLog: (work) =>
          inTransaction([sql`set local role trainwise_season_log`], work),
      }
}
