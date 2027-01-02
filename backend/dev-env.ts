import { existsSync } from 'node:fs'

import { defineManifest, type Manifest } from '@evandam93/dev-env'

import { connect } from './domain/db/connection'
import {
  localConsoleHealthUrl,
  localConsoleTicketsUrl,
  localConsoleUrl,
  localJobsUrl,
  localOwnerUrl,
  localSupportUrl,
  localWorkerUrl,
  migrateLocal,
  setLocalWorkerPassword,
} from './domain/db/migrate-local'
import {
  LOCAL_CLERK_WEBHOOK_SECRET,
  LOCAL_WEBHOOK_SECRET,
  localBrevoBindings,
  localClaudeBindings,
  localClerkBindings,
  localHeartbeatBindings,
  localHevyBindings,
  localIntervalsBindings,
  localPostHogBindings,
  localTurnstileBindings,
} from './tests/fake-intervals/local'
import { FAKE_REVENUECAT_WEBHOOK_SECRET } from './tests/fake-revenuecat/app'
import { localRevenueCatBindings } from './tests/fake-revenuecat/local'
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

/*
 * The address of a Postgres already running on the machine, for GitHub's macOS
 * runners, which cannot run Docker. Unset, dev-env starts one in Docker. Loki
 * goes too, since only the objectives spec reads it.
 */
const RUNNING_POSTGRES = process.env.RUNNING_POSTGRES

const postgresAddress = async (
  addressOf: (target: string, service: string) => Promise<string>
): Promise<string> => RUNNING_POSTGRES ?? addressOf('backend', 'postgres')

const containers: Manifest['services'] = {
  postgres: { kind: 'compose', engine: 'postgres' },
  // Once on the machine, as Grafana Cloud's Loki stands in for the objectives spec.
  loki: { kind: 'compose', shared: true },
}

// Local data only; deployed, Alchemy makes the key.
const LOCAL_PROVIDER_TOKEN_KEY =
  '6c6f63616c2d6f6e6c792d70726f76696465722d746f6b656e2d6b65792d3031'

// The API and the jobs Worker reach the same Intervals.icu, the fake one unless the developer opts in.
const intervalsBindings = async (
  settings: Readonly<Record<string, string>>,
  addressOf: (target: string, service: string) => Promise<string>
): Promise<Record<string, string>> =>
  localIntervalsBindings(
    settings,
    Object.keys(settings).length === 0 && loadDeveloperEnv() ? process.env : {},
    () =>
      addressOf('backend', 'intervals').then(
        (address) => `http://${address}`,
        () => ''
      )
  )

// Only a spec that names a launch has beta testers here.
const launchBindings = (settings: Readonly<Record<string, string>>) => ({
  LAUNCH_AT: settings.launchAt ?? '',
  BETA_TESTERS: settings.betaTesters ?? 'nobody',
})

// Deleting a User on erasure and finding one for the console reach the fake Clerk, which the fake Intervals.icu's Worker serves, unless the developer opts in.
const clerkBackendBindings = async (
  settings: Readonly<Record<string, string>>,
  addressOf: (target: string, service: string) => Promise<string>
): Promise<Record<string, string>> =>
  localClerkBindings(
    settings,
    Object.keys(settings).length === 0 && loadDeveloperEnv() ? process.env : {},
    () =>
      addressOf('backend', 'intervals').then(
        (address) => `http://${address}`,
        () => ''
      )
  )

// Hevy is served by the fake Intervals.icu's Worker too, unless the developer opts in.
const hevyBindings = async (
  settings: Readonly<Record<string, string>>,
  addressOf: (target: string, service: string) => Promise<string>
): Promise<Record<string, string>> =>
  localHevyBindings(
    settings,
    Object.keys(settings).length === 0 && loadDeveloperEnv() ? process.env : {},
    () =>
      addressOf('backend', 'intervals').then(
        (address) => `http://${address}`,
        () => ''
      )
  )

// The Coach reaches the fake Claude, which the fake Intervals.icu's Worker serves, unless the developer opts in.
const claudeBindings = async (
  settings: Readonly<Record<string, string>>,
  addressOf: (target: string, service: string) => Promise<string>
): Promise<Record<string, string>> =>
  localClaudeBindings(
    settings,
    Object.keys(settings).length === 0 && loadDeveloperEnv() ? process.env : {},
    () =>
      addressOf('backend', 'intervals').then(
        (address) => `http://${address}`,
        () => ''
      )
  )

// Erasing deletes the PostHog person at the fake PostHog in a test, which the fake Intervals.icu's Worker serves, and locally nowhere unless the developer opts in.
const posthogBindings = async (
  settings: Readonly<Record<string, string>>,
  addressOf: (target: string, service: string) => Promise<string>
): Promise<Record<string, string>> =>
  localPostHogBindings(
    settings,
    Object.keys(settings).length === 0 && loadDeveloperEnv() ? process.env : {},
    () =>
      addressOf('backend', 'intervals').then(
        (address) => `http://${address}`,
        () => ''
      )
  )

// Seeds only Users without an Athlete yet, so an existing season never moves under a screen.
const seedLocal = async (address: string): Promise<void> => {
  loadDeveloperEnv()
  const users = syntheticUsers(process.env.SYNTHETIC_ATHLETE_USERS)
  const worker = await connect(localWorkerUrl(address))
  const jobs = await connect(localJobsUrl(address), { login: 'jobs' })
  try {
    const outcomes = await seedSyntheticAthletes({ worker, jobs }, users, {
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
    await worker.close()
    await jobs.close()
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
    if (RUNNING_POSTGRES === undefined && ports.postgres === undefined)
      throw new Error('Postgres has no port.')
    const address = RUNNING_POSTGRES ?? `127.0.0.1:${ports.postgres}`
    const ownerUrl = localOwnerUrl(address)
    await migrateLocal(ownerUrl)
    await setLocalWorkerPassword(ownerUrl)
    await seedLocal(address)
  },
  // Tells the fake RevenueCat, which starts before the API, where to announce a purchase made in the app.
  afterStart: async ({ ports }) => {
    await fetch(
      `http://127.0.0.1:${ports.revenuecat}/_fake/revenuecat/webhooks/to`,
      {
        method: 'POST',
        body: JSON.stringify({
          to: `http://127.0.0.1:${ports.api}/webhooks/revenuecat`,
        }),
      }
    )
  },
  // Marks every test environment, so none ever reaches the real Intervals.icu.
  testSettings: { intervals: 'fake' },
  services: {
    ...(RUNNING_POSTGRES === undefined ? containers : {}),
    // Before the Workers, whose bindings name its address.
    intervals: {
      kind: 'worker',
      configs: ['tests/fake-intervals/wrangler.json'],
      sources: ['tests/fake-intervals'],
      readinessPath: '/health',
    },
    // Its own Worker, so a test that is not about a subscription never starts it.
    revenuecat: {
      kind: 'worker',
      configs: ['tests/fake-revenuecat/wrangler.json'],
      sources: ['tests/fake-revenuecat'],
      readinessPath: '/health',
    },
    // Its own process, so its Cron Triggers answer on its own port; started before the API, for the API's binding to it.
    jobs: {
      kind: 'worker',
      configs: ['workers/jobs/wrangler.json'],
      sources: ['workers/jobs'],
      readinessPath: '/health',
      bindings: async ({ addressOf, settings }) => ({
        // wrangler.json says production, so only a Worker started here turns on what is local-only.
        ENVIRONMENT: 'local',
        DATABASE_URL: localJobsUrl(await postgresAddress(addressOf)),
        ...(settings.sentryDsn === undefined
          ? {}
          : { SENTRY_DSN: settings.sentryDsn }),
        // A spec about something other than a burst of changes drafts at once, rather than wait out the delay.
        ...(settings.seasonPlanDraftDelaySeconds === undefined
          ? {}
          : {
              SEASON_PLAN_DRAFT_DELAY_SECONDS:
                settings.seasonPlanDraftDelaySeconds,
            }),
        // Against the fake Intervals.icu, a spec may send faster than the real one allows, rather than wait out its pace.
        ...(settings.intervalsPaceFactor === undefined
          ? {}
          : { INTERVALS_PACE_FACTOR: settings.intervalsPaceFactor }),
        PROVIDER_TOKEN_KEY: LOCAL_PROVIDER_TOKEN_KEY,
        // Only the address: the Import needs no OAuth client.
        INTERVALS_URL:
          (await intervalsBindings(settings, addressOf)).INTERVALS_URL ?? '',
        ...(await hevyBindings(settings, addressOf)),
        // The Coach prepares Proposals here on its own, reaching the same Claude as the API.
        ...(await claudeBindings(settings, addressOf)),
        ...(await posthogBindings(settings, addressOf)),
        ...(await localRevenueCatBindings(() =>
          addressOf('backend', 'revenuecat').then(
            (address) => `http://${address}`,
            // A spec that is not about a subscription starts no fake.
            () => ''
          )
        )),
        ...launchBindings(settings),
        ...(await localHeartbeatBindings(settings, () =>
          addressOf('backend', 'intervals').then(
            (address) => `http://${address}`,
            // A spec started without the fakes has no Better Stack to ping.
            () => ''
          )
        )),
      }),
    },
    // Its own process, so the console's binding reaches it whether or not the API runs.
    console: {
      kind: 'worker',
      configs: ['workers/console/wrangler.json'],
      sources: ['workers/console'],
      readinessPath: '/health',
      bindings: async ({ addressOf, settings }) => ({
        ENVIRONMENT: 'local',
        DATABASE_URL: localConsoleUrl(await postgresAddress(addressOf)),
        HEALTH_DATABASE_URL: localConsoleHealthUrl(
          await postgresAddress(addressOf)
        ),
        TICKETS_DATABASE_URL: localConsoleTicketsUrl(
          await postgresAddress(addressOf)
        ),
        ...(settings.sentryDsn === undefined
          ? {}
          : { SENTRY_DSN: settings.sentryDsn }),
        ...(await clerkBackendBindings(settings, addressOf)),
        ...launchBindings(settings),
      }),
    },
    // Its own process, so an email is posted to it on its own port, as support/README.md shows.
    support: {
      kind: 'worker',
      configs: ['workers/support/wrangler.json'],
      sources: ['workers/support'],
      readinessPath: '/health',
      bindings: async ({ addressOf, settings }) => ({
        ENVIRONMENT: 'local',
        DATABASE_URL: localSupportUrl(await postgresAddress(addressOf)),
        ...(settings.sentryDsn === undefined
          ? {}
          : { SENTRY_DSN: settings.sentryDsn }),
        ...(await clerkBackendBindings(settings, addressOf)),
      }),
    },
    // Its own process, as it deploys; it does nothing until its Workflow is started by hand.
    isolation: {
      kind: 'worker',
      configs: ['workers/isolation/wrangler.json'],
      sources: ['workers/isolation'],
      readinessPath: '/health',
      bindings: async ({ addressOf }) => {
        const address = await postgresAddress(addressOf)
        return {
          JOBS_DATABASE_URL: localJobsUrl(address),
          API_DATABASE_URL: localWorkerUrl(address),
          CONSOLE_DATABASE_URL: localConsoleUrl(address),
          CONSOLE_HEALTH_DATABASE_URL: localConsoleHealthUrl(address),
        }
      },
    },
    api: {
      kind: 'worker',
      configs: ['workers/api/wrangler.json'],
      sources: ['workers/api'],
      readinessPath: '/health',
      bindings: async ({ addressOf, settings }) => ({
        // wrangler.json says production, so a direct wrangler deploy never turns on the local-only Commands.
        ENVIRONMENT: 'local',
        DATABASE_URL: localWorkerUrl(await postgresAddress(addressOf)),
        ...(settings.sentryDsn === undefined
          ? {}
          : { SENTRY_DSN: settings.sentryDsn }),
        PROVIDER_TOKEN_KEY: LOCAL_PROVIDER_TOKEN_KEY,
        INTERVALS_WEBHOOK_SECRET: LOCAL_WEBHOOK_SECRET,
        CLERK_WEBHOOK_SIGNING_SECRET: LOCAL_CLERK_WEBHOOK_SECRET,
        REVENUECAT_WEBHOOK_SECRET: FAKE_REVENUECAT_WEBHOOK_SECRET,
        ...launchBindings(settings),
        WAITLIST_OFFER_CODE: settings.waitlistOfferCode ?? 'FIRSTYEAR',
        ...(await intervalsBindings(settings, addressOf)),
        ...(await clerkBackendBindings(settings, addressOf)),
        ...(await localTurnstileBindings(() =>
          addressOf('backend', 'intervals').then(
            (address) => `http://${address}`,
            () => ''
          )
        )),
        ...(await localBrevoBindings(() =>
          addressOf('backend', 'intervals').then(
            (address) => `http://${address}`,
            () => ''
          )
        )),
        ...(await hevyBindings(settings, addressOf)),
        ...(await claudeBindings(settings, addressOf)),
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
