import { fileURLToPath } from 'node:url'

import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client } from 'pg'

export const MIGRATIONS = fileURLToPath(
  new URL('./migrations', import.meta.url)
)

const LOCAL_PASSWORD = 'local-only'

/*
 * A dev environment's own Postgres, logged in as its owner, the server's
 * superuser, which runs the migrations, as neondb_owner does deployed.
 */
export const localOwnerUrl = (address: string): string =>
  `postgres://postgres:${LOCAL_PASSWORD}@${address}/postgres`

/*
 * The same Postgres as the Worker reaches it, logged in as trainwise_worker,
 * which row-level security holds to the signed-in athlete, as deployed. The
 * login and its password come from local-worker-login.sql.
 */
export const localWorkerUrl = (address: string): string =>
  `postgres://trainwise_worker:${LOCAL_PASSWORD}@${address}/postgres`

/*
 * Applies the committed migrations to a local database, as its owner.
 * Deployed, Alchemy applies the same folder to Neon before the Worker is
 * updated.
 */
export const migrateLocal = async (ownerUrl: string): Promise<void> => {
  const client = new Client({ connectionString: ownerUrl })
  await client.connect()
  try {
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS })
  } finally {
    await client.end()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL
  if (url === undefined || url === '')
    throw new Error(
      'Set DATABASE_URL, such as the address `pnpm env:info --json` gives.'
    )
  await migrateLocal(url)
}
