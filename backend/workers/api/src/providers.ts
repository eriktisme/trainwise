import { routePath } from 'hono/route'
import {
  ConnectHevy,
  ConnectIntervals,
  errorIdentity,
  HevyAuthorization,
  HevyRefusal,
  type IntervalsConnection,
  IntervalsRefusal,
} from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import { type Context, Hono } from 'hono'

import {
  appReturnUrl,
  type Clearing,
  type Connection,
  disconnectHevy,
  disconnectIntervals,
  finishConnectingHevy,
  finishConnectingIntervals,
  HEVY_APP_RETURN_URL,
  hevyConnectionOf,
  HevyWebhookBody,
  intervalsConnectionOf,
  IntervalsWebhookBody,
  IntervalsWebhookSecret,
  isFromHevy,
  type ProvidersSettings,
  startConnectingHevy,
  startConnectingIntervals,
  WEBHOOK_EVENTS_AT_ONCE,
  type WebhookEvent,
  webhookEventsOf,
} from '@/domain/contexts/providers'
import { log } from '@/domain/platform/log'
import { isSharedSecret } from '@/domain/platform/secret'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import {
  type ApiEnv,
  asSignedInAthlete,
  intervalsBudget,
  SERVICE,
  type V1,
} from './requests'
import { isoInstant } from '@/domain/platform/time-zone'

/**
 * Connecting, checking and disconnecting Intervals.icu and Hevy for the
 * signed-in Athlete, mounted at /v1/providers.
 */
export const providers = new Hono<V1>()

/**
 * Where Intervals.icu and Hevy return the browser and send their webhooks:
 * outside /v1, since neither carries a session.
 */
export const providerCallbacks = new Hono<{ Bindings: ApiEnv }>()

const providersSettings = (env: ApiEnv): ProvidersSettings => ({
  intervals: {
    url: env.INTERVALS_URL,
    clientId: env.INTERVALS_CLIENT_ID,
    clientSecret: env.INTERVALS_CLIENT_SECRET,
  },
  hevyUrl: env.HEVY_URL,
  hevyAuth: {
    authUrl: env.HEVY_AUTH_URL,
    clientId: env.HEVY_CLIENT_ID,
    clientSecret: env.HEVY_CLIENT_SECRET,
  },
  tokenKey: env.PROVIDER_TOKEN_KEY,
})

// Intervals.icu returns the browser here, so it is the address registered with it.
const RETURN_PATH = '/providers/intervals/return'

const redirectUriOf = (c: Context): string =>
  `${new URL(c.req.url).origin}${RETURN_PATH}`

// Hevy returns the browser here, so it is the redirect URI registered on TrainWise's Hevy app.
const HEVY_RETURN_PATH = '/providers/hevy/callback'

const hevyRedirectUriOf = (c: Context): string =>
  `${new URL(c.req.url).origin}${HEVY_RETURN_PATH}`

const statusOf = (connection: Connection | undefined): IntervalsConnection => {
  if (connection === undefined) return { status: 'not connected' }
  const connectedAt = isoInstant(connection.connectedAt)
  return connection.lostAt === null
    ? { status: 'connected', connectedAt }
    : { status: 'lost', connectedAt, lostAt: isoInstant(connection.lostAt) }
}

providers.get('/intervals', async (c) =>
  c.json(statusOf(await asSignedInAthlete(c, intervalsConnectionOf)))
)

providers.post('/intervals/authorize', intervalsBudget, async (c) => {
  const authorizeUrl = await asSignedInAthlete(c, (athlete) =>
    startConnectingIntervals(
      athlete,
      providersSettings(c.env),
      redirectUriOf(c)
    )
  )
  return c.json({ authorizeUrl })
})

providers.put('/intervals', intervalsBudget, async (c) => {
  const request = ConnectIntervals.safeParse(
    await c.req.json().catch(() => null)
  )
  if (!request.success) return c.json({ error: 'invalid' }, 400)
  const connecting = await asSignedInAthlete(c, async (athlete) => {
    const connected = await finishConnectingIntervals(
      athlete,
      providersSettings(c.env),
      { ...request.data, redirectUri: redirectUriOf(c) }
    )
    return connected
  })
  if (connecting.outcome === 'connected')
    return c.json(statusOf(connecting.connection))
  return c.json(
    IntervalsRefusal.parse({ error: connecting.outcome }),
    connecting.outcome === 'unavailable' ? 502 : 409
  )
})

providers.delete('/intervals', intervalsBudget, async (c) => {
  // Best effort: leaving TrainWise never waits on Intervals.icu, as revoking does not, and an event left behind is only a planned workout the Athlete can delete.
  const athleteId = await asSignedInAthlete(
    c,
    async (athlete) => athlete.athleteId
  )
  const clearing = await c.env.CALENDAR.clear(athleteId).catch(
    (): Clearing => ({ outcome: 'unavailable', retryAfterSeconds: 0 })
  )
  if (clearing.outcome !== 'cleared' && clearing.outcome !== 'not connected')
    log({
      service: SERVICE,
      event: 'intervals calendar not cleared',
      reason: clearing.outcome,
      route: routePath(c),
    })
  const disconnecting = await disconnectIntervals(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env)
  )
  if (
    disconnecting.outcome === 'disconnected' &&
    disconnecting.revocation !== 'revoked'
  )
    log({
      service: SERVICE,
      event: 'intervals revocation skipped',
      reason:
        disconnecting.revocation === 'unopenable'
          ? 'token did not open'
          : 'intervals unavailable',
      route: routePath(c),
    })
  return c.json(statusOf(undefined))
})

providers.get('/hevy', async (c) =>
  c.json(statusOf(await asSignedInAthlete(c, hevyConnectionOf)))
)

providers.post('/hevy/authorize', intervalsBudget, async (c) => {
  const athleteId = await asSignedInAthlete(
    c,
    async (athlete) => athlete.athleteId
  )
  const authorizeUrl = await startConnectingHevy(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env),
    athleteId,
    hevyRedirectUriOf(c)
  )
  return c.json(HevyAuthorization.parse({ authorizeUrl }))
})

// The tokens go only to Hevy and, sealed, to the database: never into a log line or a refusal.
providers.put('/hevy', intervalsBudget, async (c) => {
  const request = ConnectHevy.safeParse(await c.req.json().catch(() => null))
  if (!request.success) return c.json({ error: 'invalid' }, 400)
  const athleteId = await asSignedInAthlete(
    c,
    async (athlete) => athlete.athleteId
  )
  const connecting = await finishConnectingHevy(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env),
    athleteId,
    { ...request.data, redirectUri: hevyRedirectUriOf(c) }
  )
  if (connecting.outcome === 'connected')
    return c.json(statusOf(connecting.connection))
  log({
    service: SERVICE,
    event: 'hevy not connected',
    reason: connecting.outcome,
    route: routePath(c),
  })
  return c.json(
    HevyRefusal.parse({ error: connecting.outcome }),
    connecting.outcome === 'unavailable' ? 502 : 409
  )
})

providers.delete('/hevy', intervalsBudget, async (c) => {
  const disconnecting = await disconnectHevy(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env)
  )
  // Best effort: leaving never waits on Hevy, and an emptied routine is one the Athlete can delete.
  if (
    disconnecting.outcome === 'disconnected' &&
    disconnecting.clearing.outcome !== 'cleared'
  ) {
    const { clearing } = disconnecting
    log({
      service: SERVICE,
      event: 'hevy routines not cleared',
      reason:
        clearing.outcome === 'failed'
          ? errorIdentity(clearing.error)
          : clearing.outcome,
      route: routePath(c),
    })
    // A fault of ours or an answer Hevy changed, which the Athlete no longer sees.
    if (clearing.outcome === 'failed')
      Sentry.captureException(clearing.error, {
        contexts: { [ROUTE_CONTEXT]: { pattern: 'disconnect hevy' } },
      })
  }
  return c.json(statusOf(undefined))
})

providerCallbacks.get(RETURN_PATH, (c) =>
  c.redirect(appReturnUrl(new URL(c.req.url).searchParams), 302)
)

providerCallbacks.get(HEVY_RETURN_PATH, (c) =>
  c.redirect(
    appReturnUrl(new URL(c.req.url).searchParams, HEVY_APP_RETURN_URL),
    302
  )
)

/*
 * Hevy's webhook, sent when a connected user saves a new workout. Only a body
 * signed with the client secret is taken. Hevy wants a 200 within 5 seconds
 * and sends again after 1, 5 and 15 minutes otherwise, so the jobs Worker
 * only records a read for each Athlete holding the account, named after the
 * workout so a repeat records nothing, and the reading waits in the queue.
 */
providerCallbacks.post('/providers/hevy/webhook', async (c) => {
  const raw = await c.req.text()
  if (
    !(await isFromHevy(
      raw,
      c.req.header('Hevy-Signature'),
      c.env.HEVY_CLIENT_SECRET
    ))
  ) {
    log({ service: SERVICE, event: 'webhook refused', route: routePath(c) })
    return c.json({ error: 'unauthorized' }, 401)
  }
  const body = HevyWebhookBody.safeParse(
    (() => {
      try {
        return JSON.parse(raw) as unknown
      } catch {
        return null
      }
    })()
  )
  if (!body.success) return c.json({ error: 'invalid webhook' }, 400)
  if (body.data.type === 'workout.created')
    await c.env.WEBHOOKS.receiveHevy({
      userId: body.data.userId,
      workoutId: body.data.workoutId,
    })
  return c.json({ received: true })
})

/*
 * Intervals.icu's webhooks. Only one carrying the secret set on the app's
 * management page, compared in constant time, is taken. Intervals.icu sends
 * it as `secret` in the JSON body; the Authorization header is still read, as
 * the page also offers one, though no webhook has been seen to carry it.
 * Nothing here trusts who a webhook says it is about: the jobs Worker finds
 * every Athlete holding the account and records a message for each, and only
 * then is Intervals.icu answered, so a failure is sent again by Intervals.icu,
 * with a growing delay.
 */
providerCallbacks.post('/providers/intervals/webhook', async (c) => {
  const sent: unknown = await c.req.json().catch(() => null)
  const secret = c.env.INTERVALS_WEBHOOK_SECRET
  const [inBody, inHeader] = await Promise.all([
    isSharedSecret(IntervalsWebhookSecret.safeParse(sent).data?.secret, secret),
    isSharedSecret(c.req.header('Authorization'), secret),
  ])
  if (!inBody && !inHeader) {
    log({ service: SERVICE, event: 'webhook refused', route: routePath(c) })
    return c.json({ error: 'unauthorized' }, 401)
  }
  const body = IntervalsWebhookBody.safeParse(sent)
  if (!body.success) return c.json({ error: 'invalid webhook' }, 400)
  const events = webhookEventsOf(body.data)
  const receiving = (async () => {
    // In groups, so one long webhook never makes one huge call or transaction.
    for (let at = 0; at < events.length; at += WEBHOOK_EVENTS_AT_ONCE)
      await receiveTwice(c, events.slice(at, at + WEBHOOK_EVENTS_AT_ONCE))
  })()
  /*
   * Intervals.icu hangs up after about 2 seconds, which waking Neon's compute
   * can take: in the week to 15 December 2026, 7 of 63 webhooks were hung up on
   * after 1.3 to 2.0 seconds, each after at least 10 idle minutes, and none was
   * recorded until Intervals.icu sent it again a second or two later. This
   * keeps recording for the 30 seconds more Cloudflare allows.
   */
  c.executionCtx.waitUntil(receiving.catch(() => {}))
  await receiving
  // A body, since Intervals.icu has sent an empty 204 again as if it failed.
  return c.json({ received: true })
})

/*
 * Hands the events to the jobs Worker, and once more if that fails, as when
 * Hyperdrive gives up after 15 seconds on reaching a compute still waking.
 * Repeating records nothing twice, since each message's ID comes from its event.
 */
const receiveTwice = (
  c: Context<{ Bindings: ApiEnv }>,
  events: readonly WebhookEvent[]
): Promise<number> =>
  c.env.WEBHOOKS.receive(events).catch((error: unknown) => {
    log({
      service: SERVICE,
      event: 'webhook not recorded, trying again',
      route: routePath(c),
      reason: errorIdentity(error),
    })
    Sentry.captureException(error, {
      level: 'warning',
      contexts: { [ROUTE_CONTEXT]: { pattern: 'intervals webhook' } },
    })
    return c.env.WEBHOOKS.receive(events)
  })
