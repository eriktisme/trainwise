import * as Sentry from '@sentry/cloudflare'
import { sql } from 'drizzle-orm'
import { Hono } from 'hono'

import { connect } from '@/domain/db/connection'
import { errorIdentity, log } from '@/domain/platform/log'

const SERVICE = 'api'

/*
 * Deployed, Alchemy binds HYPERDRIVE, whose connection string reaches Neon
 * through Cloudflare's pool. Locally there is no Hyperdrive: dev-env passes
 * DATABASE_URL, the address of the environment's own Postgres.
 */
export type ApiEnv = Env & { readonly HYPERDRIVE?: Hyperdrive }

const databaseUrlOf = (env: ApiEnv): string => {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL
  if (url === '') throw new Error('The API has no database to reach.')
  return url
}

const app = new Hono<{ Bindings: ApiEnv }>()

/*
 * Ready means the database answers, so a deploy or a local start that cannot
 * reach Postgres never reports healthy.
 */
app.get('/health', async (c) => {
  const { db, close } = await connect(databaseUrlOf(c.env))
  try {
    await db.execute(sql`select 1`)
  } finally {
    c.executionCtx.waitUntil(close())
  }
  return c.json({ status: 'ok' })
})

app.onError((error, c) => {
  log({
    service: SERVICE,
    event: 'request failed',
    route: c.req.routePath,
    reason: errorIdentity(error),
  })
  Sentry.captureException(error)
  return c.json({ error: 'internal' }, 500)
})

export default Sentry.withSentry(
  (env: ApiEnv) => ({
    // Empty locally, so nothing local reaches Sentry.
    dsn: env.SENTRY_DSN,
    environment: env.ENVIRONMENT,
  }),
  app
)
