import { fileURLToPath } from 'node:url'

import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client } from 'pg'

export const MIGRATIONS = fileURLToPath(
  new URL('./migrations', import.meta.url)
)

const LOCAL_PASSWORD = 'local-only'

export const localOwnerUrl = (address: string): string =>
  `postgres://postgres:${LOCAL_PASSWORD}@${address}/postgres`

export const localWorkerUrl = (address: string): string =>
  `postgres://trainwise_worker:${LOCAL_PASSWORD}@${address}/postgres`

const withClient = async (
  url: string,
  use: (client: Client) => Promise<unknown>
): Promise<void> => {
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    await use(client)
  } finally {
    await client.end()
  }
}

export const migrateLocal = (ownerUrl: string): Promise<void> =>
  withClient(ownerUrl, (client) =>
    migrate(drizzle(client), { migrationsFolder: MIGRATIONS })
  )

// A database made before local-worker-login.sql existed has the login without this password.
export const setLocalWorkerPassword = (ownerUrl: string): Promise<void> =>
  withClient(ownerUrl, (client) =>
    client.query(
      `ALTER ROLE trainwise_worker PASSWORD ${client.escapeLiteral(LOCAL_PASSWORD)}`
    )
  )

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL
  if (url === undefined || url === '')
    throw new Error(
      'Set DATABASE_URL, such as the address `pnpm env:info --json` gives.'
    )
  await migrateLocal(url)
}
