import type { TestEnvironment } from '@evandam93/dev-env'

import { Client } from 'pg'

import { connect } from '@/domain/db/connection'

import {
  localConsoleHealthUrl,
  localConsoleTicketsUrl,
  localConsoleUrl,
  localJobsUrl,
  localOwnerUrl,
  localSupportUrl,
  localWorkerUrl,
  migrateLocal,
} from '@/domain/db/migrate-local'
import type { SeedConnections } from '@/domain/simulation/seed'

export interface LocalDatabase {
  readonly ownerUrl: string
  readonly workerUrl: string
  readonly jobsUrl: string
  readonly consoleUrl: string
  readonly consoleHealthUrl: string
  readonly consoleTicketsUrl: string
  readonly supportUrl: string
}

// A test environment skips the manifest's setup, so each file migrates its own empty database.
export const migratedDatabase = async (
  environment: TestEnvironment
): Promise<LocalDatabase> => {
  const address = environment.services.postgres?.address
  if (address === undefined) throw new Error('Postgres is not running.')
  const ownerUrl = localOwnerUrl(address)
  await migrateLocal(ownerUrl)
  return {
    ownerUrl,
    workerUrl: localWorkerUrl(address),
    jobsUrl: localJobsUrl(address),
    consoleUrl: localConsoleUrl(address),
    consoleHealthUrl: localConsoleHealthUrl(address),
    consoleTicketsUrl: localConsoleTicketsUrl(address),
    supportUrl: localSupportUrl(address),
  }
}

const withDatabase = (url: string, name: string): string => {
  const moved = new URL(url)
  moved.pathname = `/${name}`
  return moved.toString()
}

/*
 * A second empty database beside the first, copied from it while it holds
 * only its migrations, so a spec that needs two migrates once. Asked for
 * from template1, since Postgres copies only a database nobody is connected
 * to, and dropped with the rest when the lane is next emptied.
 */
export const copiedDatabase = async (
  database: LocalDatabase,
  name: string
): Promise<LocalDatabase> => {
  const template = new URL(database.ownerUrl).pathname.slice(1)
  const owner = new Client({
    connectionString: withDatabase(database.ownerUrl, 'template1'),
  })
  await owner.connect()
  try {
    await owner.query(
      `CREATE DATABASE ${owner.escapeIdentifier(name)} TEMPLATE ${owner.escapeIdentifier(template)}`
    )
  } finally {
    await owner.end()
  }
  return {
    ownerUrl: withDatabase(database.ownerUrl, name),
    workerUrl: withDatabase(database.workerUrl, name),
    jobsUrl: withDatabase(database.jobsUrl, name),
    consoleUrl: withDatabase(database.consoleUrl, name),
    consoleHealthUrl: withDatabase(database.consoleHealthUrl, name),
    consoleTicketsUrl: withDatabase(database.consoleTicketsUrl, name),
    supportUrl: withDatabase(database.supportUrl, name),
  }
}

/** Opens both Workers' logins, as seeding the Synthetic Athletes needs, and closes them after. */
export const withSeedConnections = async <T>(
  database: LocalDatabase,
  use: (connections: SeedConnections) => Promise<T>
): Promise<T> => {
  const worker = await connect(database.workerUrl)
  const jobs = await connect(database.jobsUrl, { login: 'jobs' })
  try {
    return await use({ worker, jobs })
  } finally {
    await worker.close()
    await jobs.close()
  }
}
