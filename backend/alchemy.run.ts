import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Neon from '@alchemy.run/neon'
import { readFileSync } from 'node:fs'
import { FLAGS } from '@repo/contracts'
import * as Alchemy from 'alchemy'
import * as Output from 'alchemy/Output'
import { passphraseEncryption } from 'alchemy/State/PassphraseEncryption'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Redacted from 'effect/Redacted'
import { Client } from 'pg'

import {
  BetterStackProviders,
  Heartbeat,
  Monitor,
  requireBetterStackToken,
  StatusPage,
} from './deploy/better-stack'
import { SUPPORT_ADDRESS } from './domain/platform/email'
import {
  apiObservability,
  grafanaDestinations,
  jobsObservability,
} from './deploy/grafana'
import {
  GrafanaObjectives,
  GrafanaObjectivesProvider,
} from './deploy/grafana-objectives'
import { grafanaObjectives } from './deploy/objectives'
import { FeatureFlag, FeatureFlagProvider } from './deploy/posthog-feature-flag'
import { LAUNCH_SETTINGS } from './domain/platform/launch'
import {
  API_HOST,
  EMPTY_USER_AGENT,
  SIGNED_OUT_REQUEST,
  UNSERVED_PATH,
} from './workers/api/src/edge'

import wrangler from './workers/api/wrangler.json' with { type: 'json' }
import consoleWrangler from './workers/console/wrangler.json' with { type: 'json' }
import isolationWrangler from './workers/isolation/wrangler.json' with { type: 'json' }
import supportWrangler from './workers/support/wrangler.json' with { type: 'json' }
import jobsWrangler from './workers/jobs/wrangler.json' with { type: 'json' }

const SITE_HOST = 'trainwise.dev'
// Never given a DNS record: console/README.md, under "Only on the owner's device".
const CONSOLE_HOST = `console.${SITE_HOST}`

// Read from disk, since the backend imports nothing from another app.
const SITE_HEADERS: readonly { key: string; value: string }[] = JSON.parse(
  readFileSync(
    new URL('../site/security-headers.json', import.meta.url),
    'utf8'
  )
)

// The production Clerk instance's records, as its dashboard lists them under Domains.
const CLERK_DNS = [
  {
    id: 'clerk-frontend-api',
    type: 'CNAME',
    name: 'clerk',
    content: 'frontend-api.clerk.services',
  },
  {
    id: 'clerk-account-portal',
    type: 'CNAME',
    name: 'accounts',
    content: 'accounts.clerk.services',
  },
  {
    id: 'clerk-mail',
    type: 'CNAME',
    name: 'clkmail',
    content: 'mail.qhqd1m8fc6w2.clerk.services',
  },
  {
    id: 'clerk-dkim-1',
    type: 'CNAME',
    name: 'clk._domainkey',
    content: 'dkim1.qhqd1m8fc6w2.clerk.services',
  },
  {
    id: 'clerk-dkim-2',
    type: 'CNAME',
    name: 'clk2._domainkey',
    content: 'dkim2.qhqd1m8fc6w2.clerk.services',
  },
  {
    id: 'clerk-dmarc',
    type: 'TXT',
    name: '_dmarc',
    content: 'v=DMARC1; p=none;',
  },
] as const

// Mintlify's records for the docs website at docs.trainwise.dev, as its dashboard lists them under Domain; DNS only, since Mintlify serves the address itself.
const MINTLIFY_DNS = [
  {
    id: 'mintlify-certificate',
    type: 'TXT',
    name: '_acme-challenge.docs',
    content: 'feucC2JsxVpKH6gva4-6pwlz1nbEv4G4bSxtzBrrxvk',
  },
  {
    id: 'mintlify-hostname',
    type: 'TXT',
    name: '_cf-custom-hostname.docs',
    content: 'ac36834a-8a16-4d47-b8d9-7f05028f58e3',
  },
  {
    id: 'mintlify-docs',
    type: 'CNAME',
    name: 'docs',
    content: 'cname.mintlify.builders',
  },
] as const

// Better Stack's status page, which Better Stack serves itself, so DNS only, and it can issue its certificate.
const STATUS_HOST = 'status.trainwise.dev'
const BETTER_STACK_DNS = [
  {
    id: 'better-stack-status-page',
    type: 'CNAME',
    name: 'status',
    content: 'statuspage.betteruptime.com',
  },
] as const

// marketing.trainwise.dev is delegated to Brevo, which sends the season log from it and keeps its own records for it.
// Marketing email gets its own subdomain so its reputation with inbox providers stays apart from trainwise.dev, which sends the app's own email.
const BREVO_DNS = [
  {
    id: 'brevo-ns-1',
    type: 'NS',
    name: 'marketing',
    content: 'ns1.sendinblue.com',
  },
  {
    id: 'brevo-ns-2',
    type: 'NS',
    name: 'marketing',
    content: 'ns2.sendinblue.com',
  },
] as const

const HOUR_S = 3600

// PostHog EU's private API, for erasing a person and for the app's feature flags.
const POSTHOG_API_URL = 'https://eu.posthog.com'

const WORKER_ROLE = 'trainwise_worker'
const JOBS_ROLE = 'trainwise_jobs_worker'
const CONSOLE_ROLE = 'trainwise_console'
const CONSOLE_HEALTH_ROLE = 'trainwise_console_health'
const CONSOLE_TICKETS_ROLE = 'trainwise_console_tickets'
const SUPPORT_ROLE = 'trainwise_support'

// By name, never by position: reordering a wrangler.json must not give one queue another's settings.
const named = <Key extends string, Entry extends Readonly<Record<Key, string>>>(
  entries: readonly Entry[],
  key: Key,
  name: string
): Entry => {
  const found = entries.find((entry) => entry[key] === name)
  if (found === undefined)
    throw new Error(
      `No entry in a wrangler.json has the ${key} ${name}, which alchemy.run.ts deploys; it has ${entries.map((entry) => entry[key]).join(', ')}.`
    )
  return found
}

// Neon.Role would add the login to neon_superuser, which a member can SET ROLE to and so bypass row-level security. Call it with an id: without one, every call shares the id SetWorkerPassword and only one runs.
const SetWorkerPassword = Alchemy.Action(
  'SetWorkerPassword',
  (input: {
    readonly owner: Neon.PostgresOrigin
    readonly role: string
    readonly password: Redacted.Redacted
  }) =>
    Effect.tryPromise(async () => {
      const client = new Client({
        host: input.owner.host,
        port: input.owner.port,
        database: input.owner.database,
        user: input.owner.user,
        password: Redacted.value(input.owner.password),
        ssl: true,
      })
      await client.connect()
      try {
        // Neon refuses a SCRAM verifier: its control plane takes the plain password and keeps it.
        await client.query(
          `ALTER ROLE ${input.role} WITH LOGIN PASSWORD ${client.escapeLiteral(Redacted.value(input.password))}`
        )
      } finally {
        await client.end()
      }
      return input.password
    })
)

export default Alchemy.Stack(
  'TrainWise',
  {
    providers: Layer.mergeAll(
      Cloudflare.providers(),
      Neon.providers(),
      FeatureFlagProvider(POSTHOG_API_URL),
      GrafanaObjectivesProvider(),
      BetterStackProviders()
    ),
    state: Cloudflare.state().pipe(
      Layer.provide(passphraseEncryption()),
      Layer.orDie
    ),
  },
  Effect.gen(function* () {
    // Required: without Sentry a dead message, a lost one or silent webhooks alert no one. A deploy with drift repair on repairs drift before this program reads it.
    const sentryDsn = yield* Config.NonEmptyString('SENTRY_DSN')

    const stage = yield* Alchemy.Stage
    // Required in prod: without Better Stack no one hears that the API cannot be reached or a scheduled run stopped.
    yield* requireBetterStackToken(stage)

    // Destinations are the account's, not the stage's, so only prod exports; another stage's Workers keep their telemetry in Cloudflare.
    const isProd = stage === 'prod'
    const telemetry = isProd
      ? yield* Effect.gen(function* () {
          const grafana = yield* grafanaDestinations
          const logs = yield* Cloudflare.Workers.ObservabilityDestination(
            'grafana-logs',
            grafana.logs
          )
          const traces = yield* Cloudflare.Workers.ObservabilityDestination(
            'grafana-traces',
            grafana.traces
          )
          return { logs: [logs.slug], traces: [traces.slug] }
        })
      : { logs: [], traces: [] }

    const database = yield* Neon.Project('database', {
      region: 'aws-eu-central-1',
      pgVersion: 17,
      migrations: './domain/db/migrations',
    })

    const workerPassword = yield* SetWorkerPassword('worker-login-password', {
      owner: database.origin,
      role: WORKER_ROLE,
      password: (yield* Alchemy.Random('worker-database-password')).text,
    })

    const hyperdrive = yield* Cloudflare.Hyperdrive.Connection('hyperdrive', {
      origin: {
        scheme: 'postgres',
        host: database.origin.host,
        port: database.origin.port,
        database: database.origin.database,
        user: WORKER_ROLE,
        password: workerPassword,
      },
      // A cached read is keyed by the query, not by the signed-in User.
      caching: { disabled: true },
    })

    // The jobs Worker logs in as its own role, through its own pool.
    const jobsPassword = yield* SetWorkerPassword('jobs-login-password', {
      owner: database.origin,
      role: JOBS_ROLE,
      password: (yield* Alchemy.Random('jobs-database-password')).text,
    })

    const jobsHyperdrive = yield* Cloudflare.Hyperdrive.Connection(
      'jobs-hyperdrive',
      {
        origin: {
          scheme: 'postgres',
          host: database.origin.host,
          port: database.origin.port,
          database: database.origin.database,
          user: JOBS_ROLE,
          password: jobsPassword,
        },
        caching: { disabled: true },
      }
    )

    // Seals Intervals.icu and Hevy tokens at rest; the API seals them and the jobs Worker opens them, for the Import and the Sync of Thresholds; replacing it means every Athlete connects again.
    const providerTokenKey = (yield* Alchemy.Random('provider-token-key')).text

    const messages = yield* Cloudflare.Queues.Queue('messages')
    const deadLetters = yield* Cloudflare.Queues.Queue('dead-letters')
    // Measuring's own, so no message an Athlete waits on queues behind it.
    const measuring = yield* Cloudflare.Queues.Queue('measuring')
    // The Coach's turns prepared on its own, one at a time, since each may take minutes.
    const coaching = yield* Cloudflare.Queues.Queue('coaching')
    const { workflows, durable_objects, queues } = jobsWrangler
    const workflow = named(workflows, 'binding', 'NIGHTLY_RUN')
    const importWorkflow = named(workflows, 'binding', 'HISTORY_IMPORT')
    const prepareWorkflow = named(workflows, 'binding', 'PREPARE_PROPOSAL')
    const budget = named(durable_objects.bindings, 'name', 'INTERVALS_BUDGET')
    const consumerOf = (queue: string) =>
      named(queues.consumers, 'queue', queue)
    const delivery = consumerOf('trainwise-messages')
    const deadLettering = consumerOf('trainwise-dead-letters')
    const measuringDelivery = consumerOf('trainwise-measuring')
    const coachingDelivery = consumerOf('trainwise-coaching')
    const relayBinding = named(wrangler.services, 'binding', 'JOBS')
    const webhooksBinding = named(wrangler.services, 'binding', 'WEBHOOKS')
    const erasureBinding = named(wrangler.services, 'binding', 'ERASURE')
    const calendarBinding = named(wrangler.services, 'binding', 'CALENDAR')
    const entitlementsBinding = named(
      wrangler.services,
      'binding',
      'ENTITLEMENTS'
    )

    /*
     * A thin pass-through to Claude for the Coach, with Bring Your Own Key:
     * the Anthropic key is a Provider Key the gateway keeps in Secrets Store,
     * added by hand in the dashboard, so the Worker never holds it.
     * Logging is off, since prompts and answers hold what Athletes wrote.
     * The gateway names the account's Secrets Store, which adding that key attached:
     * left out, a deploy tries to detach it, and Cloudflare refuses while the key is there.
     */
    const secretsStoreId = yield* Config.String(
      'CLOUDFLARE_SECRETS_STORE_ID'
    ).pipe(
      // Empty until step 12 of first_deploy.md adds the key, which attaches the store.
      Config.withDefault('')
    )
    const coachGateway = yield* Cloudflare.AI.Gateway('coach-gateway', {
      id: 'trainwise-coach',
      authentication: true,
      collectLogs: false,
      cacheTtl: null,
      storeId: secretsStoreId,
    })

    // The gateway's Anthropic endpoint, which the API's Coach and the jobs Worker's both reach.
    const claudeUrl = Output.interpolate`https://gateway.ai.cloudflare.com/v1/${coachGateway.accountId}/${coachGateway.gatewayId}/anthropic`

    /*
     * Each run pings its heartbeat once it completed, so one that fails or never starts goes quiet and Better Stack emails the owner.
     * Every stage would share the one Better Stack account, so only prod has them; elsewhere the address is empty and nothing is pinged.
     */
    const heartbeats = isProd
      ? {
          // Cloudflare stops a scheduled run after 15 minutes, so that is the latest its ping can come.
          hourly: yield* Heartbeat('hourly-heartbeat', {
            name: 'TrainWise hourly run',
            period: HOUR_S,
            grace: HOUR_S / 4,
          }),
          // Started at 03:30 UTC; its steps retry on their own, so it may take hours on a bad night.
          nightly: yield* Heartbeat('nightly-heartbeat', {
            name: 'TrainWise nightly run',
            period: 24 * HOUR_S,
            grace: 3 * HOUR_S,
          }),
        }
      : undefined

    const jobs = yield* Cloudflare.Worker('jobs', {
      main: `./workers/jobs/${jobsWrangler.main}`,
      compatibility: {
        date: jobsWrangler.compatibility_date,
        flags: jobsWrangler.compatibility_flags,
      },
      // Nothing outside Cloudflare has a reason to call it.
      workersDev: false,
      crons: jobsWrangler.triggers.crons,
      observability: jobsObservability(telemetry),
      env: {
        HYPERDRIVE: jobsHyperdrive,
        MESSAGES: messages,
        MEASURING: measuring,
        COACHING: coaching,
        NIGHTLY_RUN: Cloudflare.Workflow(workflow.class_name, {
          workflowName: workflow.name,
          className: workflow.class_name,
        }),
        HISTORY_IMPORT: Cloudflare.Workflow(importWorkflow.class_name, {
          workflowName: importWorkflow.name,
          className: importWorkflow.class_name,
        }),
        // The Coach's unasked turns, each call a Message Batch waited on with sleeps.
        PREPARE_PROPOSAL: Cloudflare.Workflow(prepareWorkflow.class_name, {
          workflowName: prepareWorkflow.name,
          className: prepareWorkflow.class_name,
        }),
        // One instance holds every request to Intervals.icu to the app-wide limits.
        INTERVALS_BUDGET: Cloudflare.DurableObject(budget.class_name, {
          className: budget.class_name,
        }),
        ENVIRONMENT: 'production',
        DATABASE_URL: '',
        SENTRY_DSN: sentryDsn,
        DEAD_LETTER_QUEUE: deadLetters.queueName,
        // Reads with each Athlete's own token, so it needs no client secret.
        INTERVALS_URL: 'https://intervals.icu',
        // Hevy's public API, with each Athlete's own access token, which lasts an hour and is renewed with the client secret.
        HEVY_URL: 'https://api.hevyapp.com',
        HEVY_AUTH_URL: 'https://hevy.com',
        HEVY_CLIENT_ID: Config.String('HEVY_CLIENT_ID'),
        HEVY_CLIENT_SECRET: Config.Redacted('HEVY_CLIENT_SECRET'),
        REVENUECAT_URL: 'https://api.revenuecat.com',
        REVENUECAT_PROJECT_ID: Config.String('REVENUECAT_PROJECT_ID'),
        REVENUECAT_API_KEY: Config.Redacted('REVENUECAT_API_KEY'),
        REVENUECAT_MONTHLY_PRODUCT_ID: Config.String(
          'REVENUECAT_MONTHLY_PRODUCT_ID'
        ),
        REVENUECAT_YEARLY_PRODUCT_ID: Config.String(
          'REVENUECAT_YEARLY_PRODUCT_ID'
        ),
        ...LAUNCH_SETTINGS,
        PROVIDER_TOKEN_KEY: providerTokenKey,
        // The Coach prepares Proposals here on its own, through the same gateway and token as the API's.
        CLAUDE_URL: claudeUrl,
        AI_GATEWAY_TOKEN: Config.Redacted('AI_GATEWAY_TOKEN'),
        // Erasing an account deletes its PostHog person, with the app's product events, through PostHog EU's private API.
        POSTHOG_API_URL,
        POSTHOG_PROJECT_ID: Config.String('POSTHOG_PROJECT_ID'),
        // A personal API key scoped to person:write and feature_flag:write on that project alone.
        POSTHOG_PERSONAL_API_KEY: Config.Redacted('POSTHOG_PERSONAL_API_KEY'),
        // A closed Week sends PostHog a week_closed event, through PostHog EU's ingestion, with the app's own project API key.
        POSTHOG_CAPTURE_URL: 'https://eu.i.posthog.com',
        POSTHOG_PROJECT_KEY: Config.String('POSTHOG_PROJECT_KEY'),
        // How long a burst of changes may last and still make one Draft; locally 2 seconds, for the tests.
        SEASON_PLAN_DRAFT_DELAY_SECONDS: '120',
        // The longest a retry waits, which is the queue's own 12 hours; locally 2 seconds, for the tests.
        RETRY_DELAY_CAP_SECONDS: '43200',
        // The first wait before a prepared turn's batch is checked, a minute, doubling up to 30 times it; locally 200 ms, for the tests.
        BATCH_POLL_MS: '60000',
        // How many times its per-second limits the Intervals.icu budget allows; locally a spec against the fake Intervals.icu may raise it.
        INTERVALS_PACE_FACTOR: '1',
        // Secrets, since anyone holding one could keep its heartbeat green.
        HOURLY_HEARTBEAT_URL: heartbeats?.hourly.url ?? '',
        NIGHTLY_HEARTBEAT_URL: heartbeats?.nightly.url ?? '',
      },
    })

    const settingsOf = (consumer: typeof delivery) => ({
      batchSize: consumer.max_batch_size,
      maxWaitTimeMs: consumer.max_batch_timeout * 1000,
      maxRetries: consumer.max_retries,
      retryDelay: consumer.retry_delay,
      ...('max_concurrency' in consumer
        ? { maxConcurrency: consumer.max_concurrency }
        : {}),
    })

    yield* Cloudflare.Queues.Consumer('messages-consumer', {
      queueId: messages.queueId,
      scriptName: jobs.workerName,
      deadLetterQueue: deadLetters.queueName,
      settings: settingsOf(delivery),
    })

    // One at a time, so a backlog never books the background lane further ahead than a message waits.
    yield* Cloudflare.Queues.Consumer('measuring-consumer', {
      queueId: measuring.queueId,
      scriptName: jobs.workerName,
      deadLetterQueue: deadLetters.queueName,
      settings: settingsOf(measuringDelivery),
    })

    // One turn at a time per batch, so a slow one never holds others past the consumer's time limit.
    yield* Cloudflare.Queues.Consumer('coaching-consumer', {
      queueId: coaching.queueId,
      scriptName: jobs.workerName,
      deadLetterQueue: deadLetters.queueName,
      settings: settingsOf(coachingDelivery),
    })

    // Without a consumer, a dead letter would expire unseen.
    yield* Cloudflare.Queues.Consumer('dead-letters-consumer', {
      queueId: deadLetters.queueId,
      scriptName: jobs.workerName,
      settings: settingsOf(deadLettering),
    })

    const rateLimitsOf = ({
      ratelimits,
    }: Pick<typeof wrangler, 'ratelimits'>) =>
      Object.fromEntries(
        ratelimits.map(({ name, namespace_id, simple }) => {
          if (simple.period !== 10 && simple.period !== 60)
            throw new Error(`Rate limit ${name} needs a period of 10 or 60.`)
          return [
            name,
            Cloudflare.RateLimit(name, {
              namespaceId: namespace_id,
              simple: { limit: simple.limit, period: simple.period },
            }),
          ]
        })
      )

    const turnstile = yield* Cloudflare.Turnstile.Widget('waitlist-turnstile', {
      domains: [SITE_HOST],
      mode: 'managed',
    })

    const api = yield* Cloudflare.Worker('api', {
      main: `./workers/api/${wrangler.main}`,
      // Beside the Neon project above: an Update awaits about 60 queries in turn, each a round trip to the database.
      placement: { mode: 'targeted', region: 'aws:eu-central-1' },
      observability: apiObservability(telemetry),
      compatibility: {
        date: wrangler.compatibility_date,
        flags: wrangler.compatibility_flags,
      },
      env: {
        HYPERDRIVE: hyperdrive,
        ENVIRONMENT: 'production',
        DATABASE_URL: '',
        SENTRY_DSN: sentryDsn,
        CLERK_JWT_KEY: Config.String('CLERK_JWT_KEY'),
        CLERK_ISSUER: Config.String('CLERK_ISSUER'),
        // Asks the jobs Worker to relay once a request's transaction commits.
        JOBS: Cloudflare.WorkerEntrypoint(jobs, relayBinding.entrypoint),
        // Records what an Intervals.icu or Hevy webhook asks, for every Athlete holding the account it names.
        WEBHOOKS: Cloudflare.WorkerEntrypoint(jobs, webhooksBinding.entrypoint),
        // Erases an account: the jobs Worker revokes the token through the budget or keeps it to revoke later, deletes the PostHog person and deletes the rows as trainwise_erasure.
        ERASURE: Cloudflare.WorkerEntrypoint(jobs, erasureBinding.entrypoint),
        // Before a disconnect, deletes TrainWise's events still to come from the Athlete's Intervals.icu calendar, through the budget.
        CALENDAR: Cloudflare.WorkerEntrypoint(jobs, calendarBinding.entrypoint),
        // Reads an Athlete's Entitlement at RevenueCat at once, after a purchase.
        ENTITLEMENTS: Cloudflare.WorkerEntrypoint(
          jobs,
          entitlementsBinding.entrypoint
        ),
        // Deletes the erased Athlete's User at Clerk, adds an address to its waitlist, and looks there for the Athlete who opens the paywall.
        CLERK_API_URL: 'https://api.clerk.com',
        CLERK_SECRET_KEY: Config.Redacted('CLERK_SECRET_KEY'),
        // The Signing Secret of the endpoint registered under Webhooks in Clerk's dashboard, which checks a User deleted there.
        CLERK_WEBHOOK_SIGNING_SECRET: Config.Redacted(
          'CLERK_WEBHOOK_SIGNING_SECRET'
        ),
        INTERVALS_URL: 'https://intervals.icu',
        INTERVALS_CLIENT_ID: Config.String('INTERVALS_CLIENT_ID'),
        INTERVALS_CLIENT_SECRET: Config.Redacted('INTERVALS_CLIENT_SECRET'),
        // Connects Hevy through OAuth, checks its webhook's signature with the client secret, and empties the routines when the Athlete leaves.
        HEVY_URL: 'https://api.hevyapp.com',
        HEVY_AUTH_URL: 'https://hevy.com',
        HEVY_CLIENT_ID: Config.String('HEVY_CLIENT_ID'),
        HEVY_CLIENT_SECRET: Config.Redacted('HEVY_CLIENT_SECRET'),
        REVENUECAT_WEBHOOK_SECRET: Config.Redacted('REVENUECAT_WEBHOOK_SECRET'),
        // Replacing it means every Athlete connects again.
        PROVIDER_TOKEN_KEY: providerTokenKey,
        // The webhook secret set on the Intervals.icu app's management page; empty refuses every webhook.
        INTERVALS_WEBHOOK_SECRET: Config.Redacted('INTERVALS_WEBHOOK_SECRET'),
        CLAUDE_URL: claudeUrl,
        // An API token with AI Gateway Run, sent as cf-aig-authorization; the Anthropic key stays on the gateway.
        AI_GATEWAY_TOKEN: Config.Redacted('AI_GATEWAY_TOKEN'),
        TURNSTILE_URL: 'https://challenges.cloudflare.com',
        TURNSTILE_SECRET_KEY: turnstile.secret,
        // Brevo, in the EU, sends the season log to the waitlist addresses that confirmed they want it; the API only asks it to send the double opt-in link.
        BREVO_URL: 'https://api.brevo.com',
        BREVO_API_KEY: Config.Redacted('BREVO_API_KEY'),
        BREVO_LIST_ID: Config.String('BREVO_LIST_ID'),
        BREVO_DOI_TEMPLATE_ID: Config.String('BREVO_DOI_TEMPLATE_ID'),
        // Where the double opt-in link lands once followed, the site's page saying they're subscribed.
        SEASON_LOG_CONFIRMED_URL: `https://${SITE_HOST}/season-log/confirmed`,
        // The bearer token set on Brevo's webhook, which keeps a confirmed address and removes one that unsubscribed; empty refuses every call.
        BREVO_WEBHOOK_SECRET: Config.Redacted('BREVO_WEBHOOK_SECRET'),
        ...LAUNCH_SETTINGS,
        // Empty until the app is on sale and first_deploy.md's step 8i makes the code.
        WAITLIST_OFFER_CODE: Config.Redacted('WAITLIST_OFFER_CODE').pipe(
          Config.withDefault(Redacted.make(''))
        ),
        ...rateLimitsOf(wrangler),
      },
      domain: API_HOST,
      // One public address, so the zone's security rules see every request.
      workersDev: false,
    })

    const site = yield* Cloudflare.Website.Vinext('site', {
      rootDir: '../site',
      env: {
        WAITLIST: Cloudflare.WorkerEntrypoint(api, 'Waitlist'),
        // A VITE_ prefix builds it into the page, which a site key may be.
        VITE_TURNSTILE_SITE_KEY: turnstile.sitekey,
      },
      domain: SITE_HOST,
      // One public address, so the zone's security rules see every request.
      workersDev: false,
    })

    /*
     * The support console, for the owner alone and only from a device enrolled in the account's Zero Trust team:
     * console.trainwise.dev has no DNS record, so elsewhere the name does not exist, and Access stands in front of it too.
     * Every Zero Trust piece here is account-wide; console/README.md has why each exists.
     */
    const ownerEmail = yield* Config.NonEmptyString('CONSOLE_OWNER_EMAIL')
    // The account's one team, renamed from Casefile's on 22 December 2026; its domain signs the console's Access tokens.
    const team = yield* Cloudflare.Access.Organization('team', {
      name: 'eriktisme',
      authDomain: 'eriktisme.cloudflareaccess.com',
      // Cloudflare refuses to turn this off, and alchemy sends false for a setting left out.
      strictServiceTokenAuth: true,
    })
    const oneTimePin = yield* Cloudflare.Access.IdentityProvider(
      'one-time-pin',
      { name: 'One-time PIN', type: 'onetimepin' }
    )
    // Passes only for a device whose traffic Gateway filters for this team, which the consumer WARP app's does not.
    const enrolledDevice = yield* Cloudflare.Devices.DevicePostureRule(
      'enrolled-device',
      {
        name: 'TrainWise enrolled device',
        type: 'gateway',
        description:
          "The device runs the Cloudflare One Client enrolled in this team, so Gateway filters its traffic. The console's policy requires it.",
      }
    )
    // The account's one enrolment application, which the deploy takes over: it cannot require the enrolled device, which passes only once enrolled.
    const enrolOwner = yield* Cloudflare.Access.Policy('device-enrolment', {
      name: 'TrainWise owner device enrolment',
      decision: 'allow',
      include: [{ email: ownerEmail }],
    })
    yield* Cloudflare.Access.Application('warp-enrolment', {
      type: 'warp',
      name: 'Device enrolment',
      allowedIdps: [oneTimePin.identityProviderId],
      autoRedirectToIdentity: true,
      policies: [enrolOwner.policyId],
    })
    const ownerOnEnrolledDevice = yield* Cloudflare.Access.Policy(
      'console-owner',
      {
        name: 'TrainWise console owner',
        decision: 'allow',
        include: [{ email: ownerEmail }],
        require: [{ devicePosture: enrolledDevice.postureRuleId }],
      }
    )
    const consoleAccess = yield* Cloudflare.Access.Application(
      'console-access',
      {
        type: 'self_hosted',
        name: 'TrainWise console',
        allowedIdps: [oneTimePin.identityProviderId],
        autoRedirectToIdentity: true,
        appLauncherVisible: false,
        sessionDuration: '8h',
        policies: [ownerOnEnrolledDevice.policyId],
      }
    )
    // The console's API logs in as its own role, which reads one named Athlete at a time, through its own pool.
    const consolePassword = yield* SetWorkerPassword('console-login-password', {
      owner: database.origin,
      role: CONSOLE_ROLE,
      password: (yield* Alchemy.Random('console-database-password')).text,
    })
    const consoleHyperdrive = yield* Cloudflare.Hyperdrive.Connection(
      'console-hyperdrive',
      {
        origin: {
          scheme: 'postgres',
          host: database.origin.host,
          port: database.origin.port,
          database: database.origin.database,
          user: CONSOLE_ROLE,
          password: consolePassword,
        },
        // A cached read is keyed by the query, not by the Athlete it was for.
        caching: { disabled: true },
      }
    )
    // Its own login, since the one above can read no health data; this one reads only what an operator has open.
    const consoleHealthPassword = yield* SetWorkerPassword(
      'console-health-login-password',
      {
        owner: database.origin,
        role: CONSOLE_HEALTH_ROLE,
        password: (yield* Alchemy.Random('console-health-database-password'))
          .text,
      }
    )
    const consoleHealthHyperdrive = yield* Cloudflare.Hyperdrive.Connection(
      'console-health-hyperdrive',
      {
        origin: {
          scheme: 'postgres',
          host: database.origin.host,
          port: database.origin.port,
          database: database.origin.database,
          user: CONSOLE_HEALTH_ROLE,
          password: consoleHealthPassword,
        },
        // A cached read would outlive the 15 minutes.
        caching: { disabled: true },
      }
    )
    // Its own login too: what an Athlete writes to support is read by no other, and only for a ticket an operator opened.
    const consoleTicketsPassword = yield* SetWorkerPassword(
      'console-tickets-login-password',
      {
        owner: database.origin,
        role: CONSOLE_TICKETS_ROLE,
        password: (yield* Alchemy.Random('console-tickets-database-password'))
          .text,
      }
    )
    const consoleTicketsHyperdrive = yield* Cloudflare.Hyperdrive.Connection(
      'console-tickets-hyperdrive',
      {
        origin: {
          scheme: 'postgres',
          host: database.origin.host,
          port: database.origin.port,
          database: database.origin.database,
          user: CONSOLE_TICKETS_ROLE,
          password: consoleTicketsPassword,
        },
        caching: { disabled: true },
      }
    )
    const consoleApi = yield* Cloudflare.Worker('console-api', {
      main: `./workers/console/${consoleWrangler.main}`,
      compatibility: {
        date: consoleWrangler.compatibility_date,
        flags: consoleWrangler.compatibility_flags,
      },
      // Only the console's Worker reaches it, through the binding below, once it has checked Access's token.
      workersDev: false,
      observability: jobsObservability(telemetry),
      env: {
        HYPERDRIVE: consoleHyperdrive,
        HEALTH_HYPERDRIVE: consoleHealthHyperdrive,
        TICKETS_HYPERDRIVE: consoleTicketsHyperdrive,
        ENVIRONMENT: 'production',
        DATABASE_URL: '',
        HEALTH_DATABASE_URL: '',
        TICKETS_DATABASE_URL: '',
        SENTRY_DSN: sentryDsn,
        // Sends what an operator asked for at once, and says when it is done.
        JOBS: Cloudflare.WorkerEntrypoint(jobs, relayBinding.entrypoint),
        // Emails live at Clerk, so the console's search asks it for the User behind one.
        CLERK_API_URL: 'https://api.clerk.com',
        CLERK_SECRET_KEY: Config.Redacted('CLERK_SECRET_KEY'),
        // Before launch day an Athlete's access may be TrainWise's own to give.
        ...LAUNCH_SETTINGS,
        // Asks RevenueCat about one Athlete, through the Worker that holds its key.
        REVENUECAT: Cloudflare.WorkerEntrypoint(
          jobs,
          named(consoleWrangler.services, 'binding', 'REVENUECAT').entrypoint
        ),
        // Until the owner has set the domain up for sending, as first_deploy.md describes, each send is refused and the console says so.
        EMAIL: Cloudflare.Email.SendEmail('EMAIL', {
          allowedSenderAddresses: [SUPPORT_ADDRESS],
        }),
      },
    })
    // Email to support comes in here, through a login that adds tickets and reads nothing anyone wrote.
    const supportPassword = yield* SetWorkerPassword('support-login-password', {
      owner: database.origin,
      role: SUPPORT_ROLE,
      password: (yield* Alchemy.Random('support-database-password')).text,
    })
    const supportHyperdrive = yield* Cloudflare.Hyperdrive.Connection(
      'support-hyperdrive',
      {
        origin: {
          scheme: 'postgres',
          host: database.origin.host,
          port: database.origin.port,
          database: database.origin.database,
          user: SUPPORT_ROLE,
          password: supportPassword,
        },
        caching: { disabled: true },
      }
    )
    /*
     * The owner's Email Routing rule for support@trainwise.dev names this Worker, as first_deploy.md describes.
     * Until there is one no email reaches it, and the deploy needs nothing from it.
     */
    yield* Cloudflare.Worker('support', {
      main: `./workers/support/${supportWrangler.main}`,
      compatibility: {
        date: supportWrangler.compatibility_date,
        flags: supportWrangler.compatibility_flags,
      },
      workersDev: false,
      crons: supportWrangler.triggers.crons,
      // Without invocation logs or traces, which would keep who wrote, to whom and about what.
      observability: {
        enabled: true,
        logs: {
          enabled: true,
          invocationLogs: false,
          persist: true,
          destinations: telemetry.logs,
        },
        traces: { enabled: false },
      },
      env: {
        HYPERDRIVE: supportHyperdrive,
        ENVIRONMENT: 'production',
        DATABASE_URL: '',
        SENTRY_DSN: sentryDsn,
        ...rateLimitsOf(supportWrangler),
        // To find whose account an email's address is on.
        CLERK_API_URL: 'https://api.clerk.com',
        CLERK_SECRET_KEY: Config.Redacted('CLERK_SECRET_KEY'),
      },
    })
    /*
     * Proves through the real pools that athletes stay apart, when the owner starts its Workflow from the Cloudflare account.
     * A Worker of its own, so no Worker that answers anyone holds another's login; it has no address and nothing is bound to it.
     */
    const isolationCheck = named(
      isolationWrangler.workflows,
      'binding',
      'ISOLATION_CHECK'
    )
    yield* Cloudflare.Worker('isolation', {
      main: `./workers/isolation/${isolationWrangler.main}`,
      compatibility: {
        date: isolationWrangler.compatibility_date,
        flags: isolationWrangler.compatibility_flags,
      },
      workersDev: false,
      // Its Workflow's result says everything, in counts.
      observability: { enabled: false },
      env: {
        // Only to pick the Athletes it names, as trainwise_jobs.
        JOBS_HYPERDRIVE: jobsHyperdrive,
        API_HYPERDRIVE: hyperdrive,
        CONSOLE_HYPERDRIVE: consoleHyperdrive,
        CONSOLE_HEALTH_HYPERDRIVE: consoleHealthHyperdrive,
        JOBS_DATABASE_URL: '',
        API_DATABASE_URL: '',
        CONSOLE_DATABASE_URL: '',
        CONSOLE_HEALTH_DATABASE_URL: '',
        ISOLATION_CHECK: Cloudflare.Workflow(isolationCheck.class_name, {
          workflowName: isolationCheck.name,
          className: isolationCheck.class_name,
        }),
      },
    })
    yield* Cloudflare.Website.Vinext('console', {
      rootDir: '../console',
      // Alchemy turns invocation logs on by default, and each would keep the page's URL, with the Athlete's ID, and the operator's headers.
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: { enabled: true, invocationLogs: false },
        traces: { enabled: false },
      },
      // worker/index.ts checks Access's token before vinext renders a page or any file is served.
      assets: { runWorkerFirst: true },
      env: {
        ACCESS_TEAM_DOMAIN: team.authDomain,
        ACCESS_AUD: consoleAccess.aud,
        // The console holds no database login of its own; it asks this Worker, naming the operator it checked.
        BACKEND: Cloudflare.WorkerEntrypoint(consoleApi, 'Console'),
      },
      access: consoleAccess,
      // A route, never a custom domain, which would publish a DNS record for it.
      routes: [{ pattern: `${CONSOLE_HOST}/*`, zoneName: SITE_HOST }],
      workersDev: false,
    })
    // Only the owner's enrolled device finds the name, at the zone's own edge addresses, where the route above answers it.
    yield* Cloudflare.Gateway.Rule('console-dns', {
      name: 'TrainWise console for the owner',
      action: 'override',
      filters: ['dns'],
      traffic: `any(dns.domains[*] == "${CONSOLE_HOST}")`,
      identity: `identity.email == "${ownerEmail}"`,
      ruleSettings: { overrideHost: SITE_HOST },
      enabled: true,
    })

    /*
     * The zone exists outside this stack, but each Ruleset replaces its whole
     * phase zone-wide on every deploy: a custom or rate limiting rule for any
     * other hostname in trainwise.dev, such as the site's, must be added here.
     */
    const zone = Cloudflare.Zone.Zone.lookup({ name: 'trainwise.dev' })

    // DNS only: Clerk verifies each record by looking it up, and a proxied one answers with Cloudflare's addresses.
    // The status page's and Brevo's records only in prod, the one stage with a status page and a season log.
    for (const record of [
      ...CLERK_DNS,
      ...MINTLIFY_DNS,
      ...(isProd ? [...BETTER_STACK_DNS, ...BREVO_DNS] : []),
    ])
      yield* Cloudflare.DNS.Record(record.id, {
        zoneId: zone.zoneId,
        type: record.type,
        name: record.name,
        content: record.content,
        proxied: false,
      })

    // Never a challenge or a country rule: the app and Intervals.icu cannot solve one, and athletes race abroad.
    yield* Cloudflare.Ruleset.Ruleset('edge-firewall', {
      zone,
      phase: 'http_request_firewall_custom',
      rules: [
        {
          description: 'Block every path the API does not serve',
          expression: UNSERVED_PATH,
          action: 'block',
        },
        {
          description: 'Block requests with no user agent',
          expression: EMPTY_USER_AGENT,
          action: 'block',
        },
      ],
    })

    // The Free plan's one rule: 10 requests per IP in 10 seconds covers a deploy's health checks, an OAuth return and someone joining the waitlist twice.
    yield* Cloudflare.Ruleset.Ruleset('edge-rate-limit', {
      zone,
      phase: 'http_ratelimit',
      rules: [
        {
          description:
            'Limit the paths that need no sign-in, and the waitlist form, by IP',
          expression: SIGNED_OUT_REQUEST,
          action: 'block',
          ratelimit: {
            characteristics: ['cf.colo.id', 'ip.src'],
            period: 10,
            requestsPerPeriod: 10,
            mitigationTimeout: 10,
          },
        },
      ],
    })

    // vinext's headers() never reaches the static files, so the zone sets them; scoped to the site's host, so the API's responses are untouched.
    yield* Cloudflare.Ruleset.Ruleset('site-headers', {
      zone,
      phase: 'http_response_headers_transform',
      rules: [
        {
          description: "Set the site's security headers",
          expression: `http.host eq "${SITE_HOST}"`,
          action: 'rewrite',
          actionParameters: {
            headers: Object.fromEntries(
              SITE_HEADERS.map(({ key, value }) => [
                key,
                { operation: 'set', value },
              ])
            ),
          },
        },
      ],
    })

    // It can challenge the app's requests and link previews of the site, and the Free plan cannot exempt them.
    yield* Cloudflare.BotManagement.BotManagement('bot-management', {
      zoneId: zone.zoneId,
      fightMode: false,
    })

    // Every stage would share the one PostHog project, so only prod makes the flags.
    if (isProd)
      for (const [key, name] of Object.entries(FLAGS))
        yield* FeatureFlag(`feature-flag-${key}`, { key, name })

    // The service level objectives read prod's exported lines, so only prod has them; backend/README.md, under Service level objectives, has what each counts.
    if (isProd) yield* GrafanaObjectives('objectives', grafanaObjectives())

    /*
     * Watched from outside, since an API no one can reach logs nothing; only prod, as Better Stack is one account.
     * The status page shows only these, so no alert meant for the owner alone turns it red.
     */
    if (heartbeats !== undefined) {
      const apiMonitor = yield* Monitor('api-monitor', {
        name: 'TrainWise API',
        url: `https://${API_HOST}/health`,
        // /health asks Postgres, and Neon sleeps after 5 idle minutes, so a 3-minute check would keep it awake all day.
        checkFrequency: 600,
      })
      yield* Monitor('site-monitor', {
        name: 'trainwise.dev',
        url: `https://${SITE_HOST}/`,
        checkFrequency: 180,
      })
      yield* Monitor('docs-monitor', {
        name: 'TrainWise docs',
        url: 'https://docs.trainwise.dev/',
        checkFrequency: 180,
      })
      yield* StatusPage('status-page', {
        companyName: 'TrainWise',
        companyUrl: `https://${SITE_HOST}`,
        subdomain: 'trainwise',
        customDomain: STATUS_HOST,
        timezone: 'UTC',
        parts: [
          { name: 'API', type: 'Monitor', id: apiMonitor.monitorId },
          // The hourly run relays the outbox every Sync waits in, so its silence says Syncs have stopped.
          {
            name: 'Sync',
            type: 'Heartbeat',
            id: heartbeats.hourly.heartbeatId,
          },
          {
            name: 'Nightly run',
            type: 'Heartbeat',
            id: heartbeats.nightly.heartbeatId,
          },
        ],
      })
    }

    return { apiUrl: api.url, siteUrl: site.url }
  })
)
