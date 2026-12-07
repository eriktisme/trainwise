import { Athlete, UpdatePage } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import { type Context, Hono } from 'hono'

import { currentAthlete, signIn } from '@/domain/contexts/athletes'
import { activitiesStoredAfter } from '@/domain/contexts/training'
import { type AthleteScope, connect } from '@/domain/db/connection'
import { recordMessage } from '@/domain/outbox'
import { errorIdentity, log } from '@/domain/platform/log'
import { ROUTE_CONTEXT, scrubEvent } from '@/domain/platform/sentry'
import { checkSession, type Session } from '@/domain/platform/session'

import { decodeCursor, encodeCursor } from './update-cursor'

const SERVICE = 'api'

/*
 * Deployed, Alchemy binds HYPERDRIVE, whose connection string reaches Neon
 * through Cloudflare's pool. Locally there is no Hyperdrive: dev-env passes
 * DATABASE_URL, the address of the environment's own Postgres.
 */
export type ApiEnv = Env & {
  readonly HYPERDRIVE?: Hyperdrive
  // The jobs Worker's Relay entrypoint, reached without a public URL.
  readonly JOBS: { readonly relay: () => Promise<number> }
}

const databaseUrlOf = (env: ApiEnv): string => {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL
  if (url === '') throw new Error('The API has no database to reach.')
  return url
}

const app = new Hono<{ Bindings: ApiEnv }>()

type V1 = { Bindings: ApiEnv; Variables: { session: Session } }

/*
 * Everything under /v1 belongs to a signed-in person. A request without a
 * current Clerk session is refused before any route runs.
 */
const v1 = new Hono<V1>()

v1.use(async (c, next) => {
  const check = await checkSession(c.req.header('Authorization'), {
    jwtKey: c.env.CLERK_JWT_KEY,
    issuer: c.env.CLERK_ISSUER,
  })
  if (!check.ok) {
    log({ service: SERVICE, event: 'session refused', reason: check.reason })
    return c.json({ error: 'unauthenticated' }, 401)
  }
  c.set('session', check.session)
  return next()
})

/*
 * After the response, so a request never waits on it or fails with it. A lost
 * nudge only delays a message until the hourly relay, so it is reported, not
 * retried.
 */
const nudgeRelay = (c: Context<V1>): void => {
  c.executionCtx.waitUntil(
    c.env.JOBS.relay().then(
      () => {},
      async (error: unknown) => {
        log({
          service: SERVICE,
          event: 'relay nudge failed',
          reason: errorIdentity(error),
        })
        Sentry.captureException(error, {
          contexts: { [ROUTE_CONTEXT]: { pattern: 'relay nudge' } },
        })
        await Sentry.flush(2000)
      }
    )
  )
}

// A fault thrown by `work` rolls back everything the request wrote.
const asSignedInAthlete = async <T>(
  c: Context<V1>,
  work: (scope: AthleteScope) => Promise<T>
): Promise<T> => {
  const connection = await connect(databaseUrlOf(c.env), {
    relay: () => nudgeRelay(c),
  })
  try {
    return await connection.asUser(c.var.session.userId, async (user) =>
      work(await signIn(user))
    )
  } finally {
    c.executionCtx.waitUntil(connection.close())
  }
}

v1.get('/me', async (c) => {
  const athlete = await asSignedInAthlete(c, currentAthlete)
  return c.json(
    Athlete.parse({
      id: athlete.id,
      synthetic: athlete.synthetic,
      createdAt: athlete.createdAt.toISOString(),
    })
  )
})

// About 20 KB of Activities, so a page arrives quickly on a weak signal.
const UPDATE_PAGE_SIZE = 100

// One page of an Update: what changed for the signed-in Athlete after the cursor.
v1.get('/updates', async (c) => {
  const after = decodeCursor(c.req.query('cursor'))
  if (!after.ok) return c.json({ error: 'invalid cursor' }, 400)
  const stored = await asSignedInAthlete(c, (scope) =>
    activitiesStoredAfter(scope, after.position, UPDATE_PAGE_SIZE)
  )
  return c.json(
    UpdatePage.parse({
      activities: {
        changed: stored.activities.map((activity) => ({
          id: activity.id,
          sport: activity.sport,
          name: activity.name,
          startedAt: activity.startedAt.toISOString(),
          durationSeconds: activity.durationSeconds,
          distanceMeters: activity.distanceMeters,
        })),
        // Activities are never removed yet, so nothing is.
        removed: [],
      },
      cursor: encodeCursor(stored.position),
      hasMore: stored.hasMore,
    })
  )
})

/*
 * Records a message whose handler does nothing, so the way from a request to
 * the jobs Worker can be tried before #15 adds the first real one. Never
 * deployed, since anyone signed in could fill the outbox with it.
 */
v1.post('/noop', async (c) => {
  if (c.env.ENVIRONMENT === 'production')
    return c.json({ error: 'not found' }, 404)
  await asSignedInAthlete(c, (athlete) =>
    recordMessage(athlete, { type: 'noop', payload: {} })
  )
  return c.body(null, 202)
})

app.route('/v1', v1)

/*
 * Ready means the database answers, so a deploy or a local start that cannot
 * reach Postgres never reports healthy.
 */
app.get('/health', async (c) => {
  const connection = await connect(databaseUrlOf(c.env))
  try {
    await connection.ping()
  } finally {
    c.executionCtx.waitUntil(connection.close())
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
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: c.req.routePath } },
  })
  return c.json({ error: 'internal' }, 500)
})

export default Sentry.withSentry(
  (env: ApiEnv) => ({
    // Empty locally, so nothing local reaches Sentry.
    dsn: env.SENTRY_DSN,
    environment: env.ENVIRONMENT,
    beforeSend: (event, hint) => scrubEvent(event, hint.originalException),
  }),
  app
)
