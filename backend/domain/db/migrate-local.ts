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

export const localJobsUrl = (address: string): string =>
  `postgres://trainwise_jobs_worker:${LOCAL_PASSWORD}@${address}/postgres`

export const localConsoleUrl = (address: string): string =>
  `postgres://trainwise_console:${LOCAL_PASSWORD}@${address}/postgres`

export const localConsoleHealthUrl = (address: string): string =>
  `postgres://trainwise_console_health:${LOCAL_PASSWORD}@${address}/postgres`

export const localSupportUrl = (address: string): string =>
  `postgres://trainwise_support:${LOCAL_PASSWORD}@${address}/postgres`

export const localConsoleTicketsUrl = (address: string): string =>
  `postgres://trainwise_console_tickets:${LOCAL_PASSWORD}@${address}/postgres`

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
    migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS })
  )

// A database made before local-worker-login.sql named a login has that login without this password.
export const setLocalWorkerPassword = (ownerUrl: string): Promise<void> =>
  withClient(ownerUrl, async (client) => {
    for (const login of [
      'trainwise_worker',
      'trainwise_jobs_worker',
      'trainwise_console',
      'trainwise_console_health',
      'trainwise_support',
      'trainwise_console_tickets',
    ])
      await client.query(
        `ALTER ROLE ${login} PASSWORD ${client.escapeLiteral(LOCAL_PASSWORD)}`
      )
  })

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL
  if (url === undefined || url === '')
    throw new Error(
      'Set DATABASE_URL, such as the address `pnpm env:info --json` gives.'
    )
  await migrateLocal(url)
}
