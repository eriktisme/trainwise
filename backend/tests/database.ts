import type { TestEnvironment } from '@evandam93/dev-env'

import {
  localOwnerUrl,
  localWorkerUrl,
  migrateLocal,
} from '@/domain/db/migrate-local'

export interface LocalDatabase {
  /** Logged in as the owner, which ran the migrations. */
  readonly ownerUrl: string
  /** Logged in as the Worker is given it, as trainwise_worker. */
  readonly workerUrl: string
}

/*
 * A test environment starts every file on an empty Postgres and skips the
 * manifest's setup, so a file that reads or writes data migrates its own.
 */
export const migratedDatabase = async (
  environment: TestEnvironment
): Promise<LocalDatabase> => {
  const address = environment.services.postgres?.address
  if (address === undefined) throw new Error('Postgres is not running.')
  const ownerUrl = localOwnerUrl(address)
  await migrateLocal(ownerUrl)
  return { ownerUrl, workerUrl: localWorkerUrl(address) }
}
