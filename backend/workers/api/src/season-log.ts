import type { Context } from 'hono'
import { routePath } from 'hono/route'

import { connect } from '@/domain/db/connection'
import { log } from '@/domain/platform/log'
import { stoppedAddressesOf, unsubscribe } from '@/domain/platform/season-log'
import { isSharedSecret } from '@/domain/platform/secret'

import { type ApiEnv, databaseUrlOf, SERVICE } from './requests'

/*
 * Brevo calls this when someone unsubscribes from the season log, marks it as
 * spam or cannot be reached, with the bearer token set on the webhook, and the
 * address leaves our list too. Removing one twice changes nothing, so Brevo
 * may send it again.
 */
export const brevoWebhook = async (c: Context<{ Bindings: ApiEnv }>) => {
  const authorization = c.req.header('Authorization')
  const token = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : undefined
  if (!(await isSharedSecret(token, c.env.BREVO_WEBHOOK_SECRET))) {
    log({ service: SERVICE, event: 'webhook refused', route: routePath(c) })
    return c.json({ error: 'unauthorized' }, 401)
  }
  const stopped = stoppedAddressesOf(await c.req.json().catch(() => null))
  if (stopped === undefined) return c.json({ error: 'invalid webhook' }, 400)
  if (stopped.length > 0) {
    const connection = await connect(databaseUrlOf(c.env))
    try {
      await connection.asSeasonLog((tx) => unsubscribe(tx, stopped))
    } finally {
      c.executionCtx.waitUntil(connection.close())
    }
  }
  return c.json({ received: true })
}
