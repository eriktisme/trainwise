import type { TestEnvironment } from '@evandam93/dev-env'

import {
  localOwnerUrl,
  localWorkerUrl,
  migrateLocal,
} from '@/domain/db/migrate-local'

export interface LocalDatabase {
  readonly ownerUrl: string
  readonly workerUrl: string
}

// A test environment skips the manifest's setup, so each file migrates its own empty database.
export const migratedDatabase = async (
  environment: TestEnvironment
): Promise<LocalDatabase> => {
  const address = environment.services.postgres?.address
  if (address === undefined) throw new Error('Postgres is not running.')
  const ownerUrl = localOwnerUrl(address)
  await migrateLocal(ownerUrl)
  return { ownerUrl, workerUrl: localWorkerUrl(address) }
}
