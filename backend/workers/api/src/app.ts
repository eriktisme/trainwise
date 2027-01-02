import { APP_VERSION_HEADER, errorIdentity } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import { Hono } from 'hono'
import { routePath } from 'hono/route'

import { AccountErased } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { recordMessage } from '@/domain/outbox'
import { log, OBJECTIVE_EVENTS } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'
import { checkSession } from '@/domain/platform/session'

import { answerMe, clerkWebhook, eraseAccount } from './account'
import { answerCoachMessage, stopCoachMessage } from './coach'
import { answerCommands } from './commands'
import { appVersionOf } from './app-version'
import { answerDataCopy } from './data-copy'
import { refreshMyEntitlement } from './entitlement'
import {
  answerExport,
  answerExportToken,
  deleteToken,
  exportTokenSessionOf,
  makeToken,
  renewToken,
} from './export'
import { answerOffering } from './offering'
import { providerCallbacks, providers } from './providers'
import {
  type ApiEnv,
  asSignedInAthlete,
  athleteFieldsOf,
  coachRequestsBudget,
  commandsBudget,
  databaseUrlOf,
  dataCopyBudget,
  entitlementBudget,
  exportsBudget,
  intervalsBudget,
  offeringBudget,
  scenariosBudget,
  SERVICE,
  updatesBudget,
  type V1,
} from './requests'
import { revenueCatWebhook } from './revenuecat'
import { answerScenario } from './scenarios'
import { brevoWebhook } from './season-log'
import { answerUpdate } from './updates'

export const app = new Hono<{ Bindings: ApiEnv }>()

/*
 * Everything under /v1 belongs to a signed-in person. A request without a
 * current Clerk session is refused before any route runs.
 */
const v1 = new Hono<V1>()

// Every answer to the app, refusals and faults included, so the share that worked can be measured; the health check and webhooks are outside /v1.
v1.use(async (c, next) => {
  const started = Date.now()
  await next()
  log({
    service: SERVICE,
    event: OBJECTIVE_EVENTS.requestAnswered,
    route: routePath(c, -1),
    status: c.res.status,
    ms: Date.now() - started,
    statements: c.get('statements') ?? 0,
    appVersion: appVersionOf(c.req.header(APP_VERSION_HEADER)),
    ...athleteFieldsOf(c),
  })
})

// Only locally, for the tests: anyone signed in could fill a deployed outbox with it.
v1.use('/noop', async (c, next) =>
  c.env.ENVIRONMENT === 'local' ? next() : c.json({ error: 'not found' }, 404)
)

v1.use(async (c, next) => {
  const exported = await exportTokenSessionOf(c)
  if (exported !== undefined) {
    if (!exported.ok) {
      log({
        service: SERVICE,
        event: 'session refused',
        reason: exported.reason,
      })
      return c.json({ error: 'unauthenticated' }, 401)
    }
    c.set('session', exported.session)
    c.set('exportToken', exported.token)
    return next()
  }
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

v1.get('/me', answerMe)

v1.delete('/me', intervalsBudget, eraseAccount)

v1.get('/me/data', dataCopyBudget, answerDataCopy)

v1.get('/offering', offeringBudget, answerOffering)

v1.post('/entitlement/refresh', entitlementBudget, refreshMyEntitlement)

v1.get('/updates', updatesBudget, answerUpdate)

v1.post('/commands', commandsBudget, answerCommands)

v1.post('/scenarios', scenariosBudget, answerScenario)

v1.post('/coach/messages', coachRequestsBudget, answerCoachMessage)

v1.post('/coach/messages/:id/stop', coachRequestsBudget, stopCoachMessage)

v1.get('/export', exportsBudget, answerExport)

v1.get('/export-token', exportsBudget, answerExportToken)

v1.post('/export-token', exportsBudget, makeToken)

v1.post('/export-token/renew', exportsBudget, renewToken)

v1.delete('/export-token', exportsBudget, deleteToken)

v1.post('/noop', async (c) => {
  await asSignedInAthlete(c, (athlete) =>
    recordMessage(athlete, { type: 'noop', payload: {} })
  )
  return c.body(null, 202)
})

v1.route('/providers', providers)

app.route('/v1', v1)

app.route('/', providerCallbacks)

app.post('/webhooks/clerk', clerkWebhook)

app.post('/webhooks/brevo', brevoWebhook)

app.post('/webhooks/revenuecat', revenueCatWebhook)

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
  // A session still valid for a moment after its User was erased: refused, as a signed-out one is.
  if (error instanceof AccountErased) {
    log({ service: SERVICE, event: 'session refused', reason: 'erased' })
    return c.json({ error: 'unauthenticated' }, 401)
  }
  log({
    service: SERVICE,
    event: 'request failed',
    route: routePath(c),
    reason: errorIdentity(error),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
  })
  return c.json({ error: 'internal' }, 500)
})
