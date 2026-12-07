import { fileURLToPath } from 'node:url'

import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client } from 'pg'

export const MIGRATIONS = fileURLToPath(
  new URL('./migrations', import.meta.url)
)

/*
 * The address of a dev environment's own Postgres, as the Worker is given it
 * locally. It logs in as the server's superuser, which bypasses row-level
 * security, so the Worker reaches data only through `asUser`, as deployed.
 */
export const localDatabaseUrl = (address: string): string =>
  `postgres://postgres:local-only@${address}/postgres`

/*
 * Applies the committed migrations to a local database. Deployed, Alchemy
 * applies the same folder to the Neon branch before the Worker is updated.
 */
export const migrateLocal = async (url: string): Promise<void> => {
  const client = new Client({ connectionString: url })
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
