import { sql } from 'drizzle-orm'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import * as schema from './schema'

type Database = NodePgDatabase<typeof schema>

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

export interface UserScope {
  readonly tx: Transaction
  readonly userId: string
  readonly forAthlete: (athleteId: string) => AthleteScope
}

export interface AthleteScope {
  readonly tx: Transaction
  readonly athleteId: string
}

export interface Connection {
  readonly ping: () => Promise<void>
  readonly asUser: <T>(
    userId: string,
    work: (scope: UserScope) => Promise<T>
  ) => Promise<T>
  readonly close: () => Promise<void>
}

const guarded = (tx: Transaction, isOpen: () => boolean): Transaction =>
  new Proxy(tx, {
    get: (target, property, receiver) => {
      if (!isOpen())
        throw new Error('A transaction was used after it had ended.')
      return Reflect.get(target, property, receiver)
    },
  })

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
      // Two calls at once would share one transaction.
      if (busy) throw new Error('A connection runs one transaction at a time.')
      busy = true
      let open = true
      try {
        return await db.transaction(async (raw) => {
          // Transaction-local, so it never reaches the next transaction on a pooled connection.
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
