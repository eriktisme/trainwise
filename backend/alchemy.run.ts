import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Neon from '@alchemy.run/neon'
import * as Alchemy from 'alchemy'
import { passphraseEncryption } from 'alchemy/State/PassphraseEncryption'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Redacted from 'effect/Redacted'
import { Client } from 'pg'

import { scramVerifier } from './domain/db/scram-verifier'
import wrangler from './workers/api/wrangler.json' with { type: 'json' }
import jobsWrangler from './workers/jobs/wrangler.json' with { type: 'json' }

const WORKER_ROLE = 'trainwise_worker'
const JOBS_ROLE = 'trainwise_jobs_worker'

// Neon.Role would add the login to neon_superuser.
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
        const verifier = scramVerifier(Redacted.value(input.password))
        await client.query(
          `ALTER ROLE ${input.role} WITH LOGIN PASSWORD ${client.escapeLiteral(verifier)}`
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
    providers: Layer.mergeAll(Cloudflare.providers(), Neon.providers()),
    state: Cloudflare.state().pipe(
      Layer.provide(passphraseEncryption()),
      Layer.orDie
    ),
  },
  Effect.gen(function* () {
    const database = yield* Neon.Project('database', {
      region: 'aws-eu-central-1',
      pgVersion: 17,
      migrations: './domain/db/migrations',
    })

    const workerPassword = yield* SetWorkerPassword({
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
    const jobsPassword = yield* SetWorkerPassword({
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

    const messages = yield* Cloudflare.Queues.Queue('messages')
    const deadLetters = yield* Cloudflare.Queues.Queue('dead-letters')
    const [workflow] = jobsWrangler.workflows
    const [delivery, deadLettering] = jobsWrangler.queues.consumers
    const [relayBinding] = wrangler.services
    if (
      workflow === undefined ||
      delivery === undefined ||
      deadLettering === undefined ||
      relayBinding === undefined
    )
      throw new Error(
        "A wrangler.json has lost the jobs Workflow, a queue consumer or the API's binding to the jobs Worker."
      )

    const jobs = yield* Cloudflare.Worker('jobs', {
      main: `./workers/jobs/${jobsWrangler.main}`,
      compatibility: {
        date: jobsWrangler.compatibility_date,
        flags: jobsWrangler.compatibility_flags,
      },
      // Nothing outside Cloudflare has a reason to call it.
      workersDev: false,
      crons: jobsWrangler.triggers.crons,
      env: {
        HYPERDRIVE: jobsHyperdrive,
        MESSAGES: messages,
        NIGHTLY_RUN: Cloudflare.Workflow(workflow.class_name, {
          workflowName: workflow.name,
          className: workflow.class_name,
        }),
        ENVIRONMENT: 'production',
        DATABASE_URL: '',
        SENTRY_DSN: Config.String('SENTRY_DSN').pipe(Config.withDefault('')),
        DEAD_LETTER_QUEUE: deadLetters.queueName,
      },
    })

    const settingsOf = (consumer: typeof delivery) => ({
      batchSize: consumer.max_batch_size,
      maxWaitTimeMs: consumer.max_batch_timeout * 1000,
      maxRetries: consumer.max_retries,
      retryDelay: consumer.retry_delay,
    })

    yield* Cloudflare.Queues.Consumer('messages-consumer', {
      queueId: messages.queueId,
      scriptName: jobs.workerName,
      deadLetterQueue: deadLetters.queueName,
      settings: settingsOf(delivery),
    })

    // Without a consumer, a dead letter would expire unseen.
    yield* Cloudflare.Queues.Consumer('dead-letters-consumer', {
      queueId: deadLetters.queueId,
      scriptName: jobs.workerName,
      settings: settingsOf(deadLettering),
    })

    const api = yield* Cloudflare.Worker('api', {
      main: `./workers/api/${wrangler.main}`,
      compatibility: {
        date: wrangler.compatibility_date,
        flags: wrangler.compatibility_flags,
      },
      env: {
        HYPERDRIVE: hyperdrive,
        ENVIRONMENT: 'production',
        DATABASE_URL: '',
        SENTRY_DSN: Config.String('SENTRY_DSN').pipe(Config.withDefault('')),
        CLERK_JWT_KEY: Config.String('CLERK_JWT_KEY'),
        CLERK_ISSUER: Config.String('CLERK_ISSUER'),
        // Asks the jobs Worker to relay once a request's transaction commits.
        JOBS: Cloudflare.WorkerEntrypoint(jobs, relayBinding.entrypoint),
        INTERVALS_URL: 'https://intervals.icu',
        INTERVALS_CLIENT_ID: Config.String('INTERVALS_CLIENT_ID'),
        INTERVALS_CLIENT_SECRET: Config.Redacted('INTERVALS_CLIENT_SECRET'),
        // Seals Intervals.icu tokens at rest; replacing it means every Athlete connects again.
        PROVIDER_TOKEN_KEY: (yield* Alchemy.Random('provider-token-key')).text,
      },
      domain: 'api.trainwise.dev',
      // One public address, so the zone's security rules see every request.
      workersDev: false,
    })

    return { apiUrl: api.url }
  })
)
