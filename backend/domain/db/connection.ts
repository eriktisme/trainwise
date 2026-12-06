import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import * as schema from './schema'

export type Database = NodePgDatabase<typeof schema>

export interface Connection {
  readonly db: Database
  readonly close: () => Promise<void>
}

/*
 * One client per request. Deployed, the URL is Hyperdrive's, which keeps the
 * pool next to the database, so a Worker never holds a socket across
 * requests; locally it is the dev environment's Postgres.
 */
export const connect = async (url: string): Promise<Connection> => {
  const client = new Client({ connectionString: url })
  await client.connect()
  return {
    db: drizzle(client, { schema }),
    close: () => client.end(),
  }
}
