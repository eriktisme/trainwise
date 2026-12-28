import * as Sentry from '@sentry/cloudflare'
import type { Context } from 'hono'
import { routePath } from 'hono/route'

import { isFromRevenueCat, revenueCatEventOf } from '@/domain/contexts/athletes'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import { type ApiEnv, SERVICE } from './requests'

class RevenueCatWebhookSecretMissing extends Error {
  override readonly name = 'RevenueCatWebhookSecretMissing'
}

/*
 * RevenueCat's webhook, sent when anything about a subscription changes.
 * Only one it signed is taken, and only to learn whom to ask RevenueCat's
 * API about, and that a trial was had: the jobs Worker records a read for
 * each Athlete it names, and the reading waits in the queue. RevenueCat
 * takes only a 200 as delivered and tries again five times over about 80
 * minutes, so an event of no use here gets one too.
 */
export const revenueCatWebhook = async (c: Context<{ Bindings: ApiEnv }>) => {
  const secret = c.env.REVENUECAT_WEBHOOK_SECRET
  if (secret === '') {
    log({ service: SERVICE, event: 'webhook failed', reason: 'secret missing' })
    Sentry.captureException(new RevenueCatWebhookSecretMissing(), {
      contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
    })
    return c.json({ error: 'internal' }, 500)
  }
  const raw = await c.req.arrayBuffer()
  const signature = c.req.header('X-RevenueCat-Webhook-Signature')
  if (!(await isFromRevenueCat(raw, signature, secret, new Date()))) {
    log({ service: SERVICE, event: 'webhook refused', route: routePath(c) })
    return c.json({ error: 'unauthorized' }, 401)
  }
  const event = revenueCatEventOf(raw)
  if (event === undefined) {
    log({ service: SERVICE, event: 'webhook unread', route: routePath(c) })
    return c.json({ error: 'invalid webhook' }, 400)
  }
  if (event.athleteIds.length > 0) await c.env.WEBHOOKS.receiveRevenueCat(event)
  return c.json({ received: true })
}
