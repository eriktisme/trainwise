import type { TestEnvironment } from '@evandam93/dev-env'

import { connect } from '@/domain/db/connection'

import {
  localJobsUrl,
  localOwnerUrl,
  localWorkerUrl,
  migrateLocal,
} from '@/domain/db/migrate-local'
import type { SeedConnections } from '@/domain/simulation/seed'

export interface LocalDatabase {
  readonly ownerUrl: string
  readonly workerUrl: string
  readonly jobsUrl: string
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
