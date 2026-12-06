import { fileURLToPath } from 'node:url'

import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client } from 'pg'

export const MIGRATIONS = fileURLToPath(
  new URL('./migrations', import.meta.url)
)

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
