import { defineManifest } from '@evandam93/dev-env'

import { migrateLocal } from './domain/db/migrate-local'

const localDatabase = (address: string) =>
  `postgres://postgres:local-only@${address}/postgres`

export default defineManifest({
  // What every test environment is built from without importing it.
  shared: ['domain/db/migrations/**', '/packages/config/**', 'turbo.json'],
  // Runs before the Workers start on every dev start; a test file migrates its own empty database.
  setup: async ({ ports }) => {
    if (ports.postgres === undefined) throw new Error('Postgres has no port.')
    await migrateLocal(localDatabase(`127.0.0.1:${ports.postgres}`))
  },
  services: {
    postgres: { kind: 'compose' },
    api: {
      kind: 'worker',
      configs: ['workers/api/wrangler.json'],
      sources: ['workers/api'],
      readinessPath: '/health',
      bindings: async ({ addressOf }) => ({
        DATABASE_URL: localDatabase(await addressOf('backend', 'postgres')),
      }),
    },
  },
})
