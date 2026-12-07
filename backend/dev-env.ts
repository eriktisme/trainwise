import { existsSync } from 'node:fs'

import { defineManifest } from '@evandam93/dev-env'

import { connect } from './domain/db/connection'
import {
  localJobsUrl,
  localOwnerUrl,
  localWorkerUrl,
  migrateLocal,
  setLocalWorkerPassword,
} from './domain/db/migrate-local'
import {
  LOCAL_SEED,
  seedSyntheticAthletes,
  syntheticUsers,
} from './domain/simulation/seed'

/*
 * A developer's own Clerk development instance, from backend/.env, which git
 * ignores, so a phone signed in to it reaches the local API. A test passes
 * its own stand-in's key and issuer as settings instead, and never reads it.
 */
const ENV_FILE = `${import.meta.dirname}/.env`

const loadDeveloperEnv = (): boolean => {
  if (!existsSync(ENV_FILE)) return false
  process.loadEnvFile(ENV_FILE)
  return true
}

const developerClerk = (): Record<string, string> => {
  if (!loadDeveloperEnv()) return {}
  return {
    CLERK_JWT_KEY: process.env.CLERK_JWT_KEY ?? '',
    CLERK_ISSUER: process.env.CLERK_ISSUER ?? '',
  }
}

// Seeds only Users without an Athlete yet, so an existing season never moves under a screen.
const seedLocal = async (workerUrl: string): Promise<void> => {
  loadDeveloperEnv()
  const users = syntheticUsers(process.env.SYNTHETIC_ATHLETE_USERS)
  const connection = await connect(workerUrl)
  try {
    const outcomes = await seedSyntheticAthletes(connection, users, {
      seed: LOCAL_SEED,
      endsOn: new Date(),
    })
    const real = Object.entries(outcomes).filter(
      ([, outcome]) => outcome === 'real athlete'
    )
    if (real.length > 0)
      throw new Error(
        `SYNTHETIC_ATHLETE_USERS names a User who already has a real Athlete, for ${real.map(([key]) => key).join(', ')}. Name another User, or run pnpm env:reset backend.`
      )
  } finally {
    await connection.close()
  }
}

export default defineManifest({
  // What every test environment is built from without importing it.
  shared: [
    'domain/db/migrations/**',
    'domain/db/local-worker-login.sql',
    'tests/scenarios/budget.ts',
    '/packages/config/**',
    '/.github/actions/**',
    '/.github/workflows/ci.yml',
    'turbo.json',
  ],
  // Runs before the Workers start on every dev start; a test file migrates its own empty database.
  setup: async ({ ports }) => {
    if (ports.postgres === undefined) throw new Error('Postgres has no port.')
    const address = `127.0.0.1:${ports.postgres}`
    const ownerUrl = localOwnerUrl(address)
    await migrateLocal(ownerUrl)
    await setLocalWorkerPassword(ownerUrl)
    await seedLocal(localWorkerUrl(address))
  },
  services: {
    postgres: { kind: 'compose', engine: 'postgres' },
    // Its own process, so its Cron Triggers answer on its own port; started first, for the API's binding to it.
    jobs: {
      kind: 'worker',
      configs: ['workers/jobs/wrangler.json'],
      sources: ['workers/jobs'],
      readinessPath: '/health',
      bindings: async ({ addressOf, settings }) => ({
        DATABASE_URL: localJobsUrl(await addressOf('backend', 'postgres')),
        ...(settings.sentryDsn === undefined
          ? {}
          : { SENTRY_DSN: settings.sentryDsn }),
      }),
    },
    api: {
      kind: 'worker',
      configs: ['workers/api/wrangler.json'],
      sources: ['workers/api'],
      readinessPath: '/health',
      bindings: async ({ addressOf, settings }) => ({
        DATABASE_URL: localWorkerUrl(await addressOf('backend', 'postgres')),
        ...(settings.sentryDsn === undefined
          ? {}
          : { SENTRY_DSN: settings.sentryDsn }),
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
