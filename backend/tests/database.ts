import type { TestEnvironment } from '@evandam93/dev-env'

import { localDatabaseUrl, migrateLocal } from '@/domain/db/migrate-local'

/*
 * A test environment starts every file on an empty Postgres and skips the
 * manifest's setup, so a file that reads or writes data migrates its own.
 * Answers the address the Worker is given, logged in as the Worker is.
 */
export const migratedDatabase = async (
  environment: TestEnvironment
): Promise<string> => {
  const address = environment.services.postgres?.address
  if (address === undefined) throw new Error('Postgres is not running.')
  const url = localDatabaseUrl(address)
  await migrateLocal(url)
  return url
}
