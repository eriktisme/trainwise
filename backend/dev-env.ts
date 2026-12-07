import { existsSync } from 'node:fs'

import { defineManifest } from '@evandam93/dev-env'

import { migrateLocal } from './domain/db/migrate-local'

const localDatabase = (address: string) =>
  `postgres://postgres:local-only@${address}/postgres`

/*
 * A developer's own Clerk development instance, from backend/.env, which git
 * ignores, so a phone signed in to it reaches the local API. A test passes
 * its own stand-in's key and issuer as settings instead, and never reads it.
 */
const ENV_FILE = `${import.meta.dirname}/.env`

const developerClerk = (): Record<string, string> => {
  if (!existsSync(ENV_FILE)) return {}
  process.loadEnvFile(ENV_FILE)
  return {
    CLERK_JWT_KEY: process.env.CLERK_JWT_KEY ?? '',
    CLERK_ISSUER: process.env.CLERK_ISSUER ?? '',
  }
}

export default defineManifest({
  // What every test environment is built from without importing it, and what runs every spec.
  shared: [
    'domain/db/migrations/**',
    'tests/scenarios/budget.ts',
    'tests/scenarios/lanes.ts',
    'tests/scenarios/start-lane.ts',
    '/packages/config/**',
    '/.github/actions/**',
    '/.github/workflows/ci.yml',
    'turbo.json',
  ],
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
      bindings: async ({ addressOf, settings }) => ({
        DATABASE_URL: localDatabase(await addressOf('backend', 'postgres')),
        ...(settings.clerkJwtKey === undefined
          ? developerClerk()
          : {
              CLERK_JWT_KEY: settings.clerkJwtKey,
              CLERK_ISSUER: settings.clerkIssuer ?? '',
            }),
      }),
    },
  },
})
