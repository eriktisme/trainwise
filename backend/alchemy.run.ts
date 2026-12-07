import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Neon from '@alchemy.run/neon'
import * as Alchemy from 'alchemy'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Redacted from 'effect/Redacted'
import { Client } from 'pg'

import wrangler from './workers/api/wrangler.json' with { type: 'json' }

const WORKER_ROLE = 'trainwise_worker'

/*
 * Gives trainwise_worker, the login the Worker connects as, its password. The
 * migrations make the role in SQL, without one, because Neon's API makes every
 * role it creates a member of neon_superuser, which bypasses row-level
 * security. This runs as the owner after the migrations, whenever the password
 * changes, and hands the password on so Hyperdrive is made only after it.
 * Not yet run against Neon: the first deploy is its first test.
 */
const SetWorkerPassword = Alchemy.Action(
  'SetWorkerPassword',
  (input: {
    readonly ownerUri: string
    readonly password: Redacted.Redacted
  }) =>
    Effect.tryPromise(async () => {
      const client = new Client({ connectionString: input.ownerUri })
      await client.connect()
      try {
        await client.query(
          `ALTER ROLE ${WORKER_ROLE} WITH LOGIN PASSWORD ${client.escapeLiteral(Redacted.value(input.password))}`
        )
      } finally {
        await client.end()
      }
      return input.password
    })
)

/*
 * The cloud set-up: one Neon project, Hyperdrive in front of it, and the API
 * Worker. Only `prod` is deployed today; any other stage, such as
 * `alchemy deploy --stage staging`, gets its own copy of every resource.
 *
 * The Worker's name, compatibility settings and variable names come from its
 * wrangler.json, which the local environment runs, so the two cannot drift.
 */
export default Alchemy.Stack(
  'TrainWise',
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Neon.providers()),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const database = yield* Neon.Project('database', {
      region: 'aws-eu-central-1',
      pgVersion: 17,
      migrations: './domain/db/migrations',
    })

    const workerPassword = yield* SetWorkerPassword({
      ownerUri: database.connectionUri,
      password: (yield* Alchemy.Random('worker-database-password')).text,
    })

    // The Worker reaches Neon as trainwise_worker, never as the owner.
    const hyperdrive = yield* Cloudflare.Hyperdrive.Connection('hyperdrive', {
      origin: {
        scheme: 'postgres',
        host: database.origin.host,
        port: database.origin.port,
        database: database.origin.database,
        user: WORKER_ROLE,
        password: workerPassword,
      },
      // A cached read could answer one athlete with a result read for
      // another, behind the back of row-level security, so nothing is cached.
      caching: { disabled: true },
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
        // Required: without them the API refuses every signed-in request.
        CLERK_JWT_KEY: Config.String('CLERK_JWT_KEY'),
        CLERK_ISSUER: Config.String('CLERK_ISSUER'),
      },
    })

    return { apiUrl: api.url }
  })
)
