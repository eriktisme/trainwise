import { sql } from 'drizzle-orm'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import * as schema from './schema'

type Database = NodePgDatabase<typeof schema>

/** A transaction running as the API's role, the only way code reaches data. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** A transaction for one signed-in User, before their Athlete is known. */
export interface UserScope {
  readonly tx: Transaction
  readonly userId: string
  /** Names the Athlete the rest of the transaction is for. */
  readonly forAthlete: (athleteId: string) => Promise<AthleteScope>
}

/** A transaction for one Athlete: every table answers only with their rows. */
export interface AthleteScope {
  readonly tx: Transaction
  readonly athleteId: string
}

export interface Connection {
  /** Answers once the database does, without reading any table. */
  readonly ping: () => Promise<void>
  /**
   * Runs `work` in one transaction as `trainwise_api`, for one User. Both
   * the role and the User are set with the transaction-local form of SET,
   * so they end with it and never reach the next transaction on the same
   * connection, which matters behind Hyperdrive's pool.
   */
  readonly asUser: <T>(
    userId: string,
    work: (scope: UserScope) => Promise<T>
  ) => Promise<T>
  readonly close: () => Promise<void>
}

/*
 * One client per request. Deployed, the URL is Hyperdrive's, which keeps the
 * pool next to the database, so a Worker never holds a socket across
 * requests; locally it is the dev environment's Postgres.
 *
 * The login role a URL names may own the tables and bypass row-level
 * security, as Neon's roles do, so no raw handle leaves this file: data is
 * reached only through `asUser`. A role for jobs that span athletes would be
 * a third, logged way in, beside it.
 */
export const connect = async (url: string): Promise<Connection> => {
  const client = new Client({ connectionString: url })
  await client.connect()
  const db = drizzle(client, { schema })
  return {
    ping: async () => {
      await db.execute(sql`select 1`)
    },
    asUser: (userId, work) =>
      db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('role', 'trainwise_api', true), set_config('app.user_id', ${userId}, true)`
        )
        return work({
          tx,
          userId,
          forAthlete: async (athleteId) => {
            await tx.execute(
              sql`select set_config('app.athlete_id', ${athleteId}, true)`
            )
            return { tx, athleteId }
          },
        })
      }),
    close: () => client.end(),
  }
}
