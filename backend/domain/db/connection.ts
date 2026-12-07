import { sql } from 'drizzle-orm'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import * as schema from './schema'

type Database = NodePgDatabase<typeof schema>

/** A request's transaction, the only way code reaches data. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** A transaction for one signed-in User, before their Athlete is known. */
export interface UserScope {
  readonly tx: Transaction
  readonly userId: string
  /** Binds the rest of the transaction's code to the User's Athlete. */
  readonly forAthlete: (athleteId: string) => AthleteScope
}

/**
 * A transaction for one Athlete. Its repositories name the Athlete in every
 * query; the database works the Athlete out from the User on its own.
 */
export interface AthleteScope {
  readonly tx: Transaction
  readonly athleteId: string
}

export interface Connection {
  /** Answers once the database does, without reading any table. */
  readonly ping: () => Promise<void>
  /**
   * Runs `work` in one transaction for one User, named in `app.user_id` with
   * the transaction-local form of SET, so it ends with the transaction and
   * never reaches the next one on the same connection, which matters behind
   * Hyperdrive's pool. One at a time: a second call while one runs is
   * refused, since both would share one transaction.
   */
  readonly asUser: <T>(
    userId: string,
    work: (scope: UserScope) => Promise<T>
  ) => Promise<T>
  readonly close: () => Promise<void>
}

/*
 * A transaction that throws once its `asUser` has settled, so a scope kept
 * past its transaction cannot run queries as if it were still in it.
 */
const guarded = (tx: Transaction, isOpen: () => boolean): Transaction =>
  new Proxy(tx, {
    get: (target, property, receiver) => {
      if (!isOpen())
        throw new Error('A transaction was used after it had ended.')
      return Reflect.get(target, property, receiver)
    },
  })

/*
 * One client per request. Deployed, the URL is Hyperdrive's, which keeps the
 * pool next to the database, so a Worker never holds a socket across
 * requests; locally it is the dev environment's Postgres.
 *
 * Either way it logs in as trainwise_worker, which row-level security holds
 * to the signed-in athlete in every query, in a transaction or not. A role
 * for jobs that span athletes would be a separate login, with its own way in.
 */
export const connect = async (url: string): Promise<Connection> => {
  const client = new Client({ connectionString: url })
  await client.connect()
  const db = drizzle(client, { schema })
  let busy = false
  return {
    ping: async () => {
      await db.execute(sql`select 1`)
    },
    asUser: async (userId, work) => {
      if (busy) throw new Error('A connection runs one transaction at a time.')
      busy = true
      let open = true
      try {
        return await db.transaction(async (raw) => {
          await raw.execute(
            sql`select set_config('app.user_id', ${userId}, true)`
          )
          const tx = guarded(raw, () => open)
          try {
            return await work({
              tx,
              userId,
              forAthlete: (athleteId) => ({ tx, athleteId }),
            })
          } finally {
            open = false
          }
        })
      } finally {
        busy = false
      }
    },
    close: () => client.end(),
  }
}
