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
   * `jobs` for the jobs Worker's login, which inherits nothing, so `asUser`
   * takes the API's role for its one transaction.
   */
  readonly login?: 'api' | 'jobs'
}

export interface Connection {
  readonly ping: () => Promise<void>
  readonly asUser: <T>(
    userId: string,
    work: (scope: UserScope) => Promise<T>
  ) => Promise<T>
  /** For the jobs Worker's login, which holds nothing until a transaction takes the relay's role. */
  readonly asRelay: <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>
  /** For the jobs Worker's login: reads across real Athletes as trainwise_jobs, never Synthetic ones. */
  readonly acrossAthletes: <T>(
    work: (tx: Transaction) => Promise<T>
  ) => Promise<T>
  readonly close: () => Promise<void>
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

export const connect = async (
  url: string,
  options: ConnectOptions = {}
): Promise<Connection> => {
  const client = new Client({ connectionString: url })
  await client.connect()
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
  return {
    ping: async () => {
      await db.execute(sql`select 1`)
    },
    asUser: async (userId, work) => {
      let relay = false
      const relayAfterCommit = () => {
        relay = true
      }
      const result = await inTransaction(
        [
          ...(options.login === 'jobs'
            ? [sql`set local role trainwise_api`]
            : []),
          // Transaction-local, so it never reaches the next transaction on a pooled connection.
          sql`select set_config('app.user_id', ${userId}, true)`,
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
    },
    asRelay: (work) =>
      inTransaction([sql`set local role trainwise_relay`], work),
    acrossAthletes: (work) =>
      inTransaction([sql`set local role trainwise_jobs`], work),
    close: () => client.end(),
  }
}
