import { type SQL, sql } from 'drizzle-orm'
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
  /** Asks for the outbox to be relayed once this transaction commits; recordMessage calls it. */
  readonly relayAfterCommit: () => void
}

export interface ConnectOptions {
  /** Called once a transaction that asked for it has committed, and never inside one. */
  readonly relay?: () => void
}

export interface Connection {
  readonly ping: () => Promise<void>
  readonly asUser: <T>(
    userId: string,
    work: (scope: UserScope) => Promise<T>
  ) => Promise<T>
  /** For the jobs Worker's login, which holds nothing until a transaction takes the relay's role. */
  readonly asRelay: <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>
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

export const connect = async (
  url: string,
  options: ConnectOptions = {}
): Promise<Connection> => {
  const client = new Client({ connectionString: url })
  await client.connect()
  const db = drizzle(client, { schema })
  let busy = false
  const inTransaction = async <T>(
    first: SQL,
    work: (tx: Transaction) => Promise<T>
  ): Promise<T> => {
    // Two calls at once would share one transaction.
    if (busy) throw new Error('A connection runs one transaction at a time.')
    busy = true
    let open = true
    try {
      return await db.transaction(async (raw) => {
        await raw.execute(first)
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
        // Transaction-local, so it never reaches the next transaction on a pooled connection.
        sql`select set_config('app.user_id', ${userId}, true)`,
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
    asRelay: (work) => inTransaction(sql`set local role trainwise_relay`, work),
    close: () => client.end(),
  }
}
