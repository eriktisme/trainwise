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

const WORKER_ROLE = 'trainwise_worker'

// Neon.Role would add the login to neon_superuser.
const SetWorkerPassword = Alchemy.Action(
  'SetWorkerPassword',
  (input: {
    readonly owner: Neon.PostgresOrigin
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
          `ALTER ROLE ${WORKER_ROLE} WITH LOGIN PASSWORD ${client.escapeLiteral(verifier)}`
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
      },
      domain: 'api.trainwise.dev',
      // One public address, so the zone's security rules see every request.
      workersDev: false,
    })

    return { apiUrl: api.url }
  })
)
