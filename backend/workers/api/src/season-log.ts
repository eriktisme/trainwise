import type { Context } from 'hono'
import { routePath } from 'hono/route'

import { connect } from '@/domain/db/connection'
import { log } from '@/domain/platform/log'
import {
  applySeasonLogChanges,
  seasonLogChangesOf,
} from '@/domain/platform/season-log'
import { isSharedSecret } from '@/domain/platform/secret'

import { type ApiEnv, databaseUrlOf, SERVICE } from './requests'

/*
 * Brevo calls this, with the bearer token set on the webhook, when an address
 * joins the season log's list, which only its double opt-in link does, and
 * when someone unsubscribes, marks it as spam or cannot be reached. Our list
 * follows: a confirmed address is kept, a stopped one removed. Each change
 * made twice changes nothing, so Brevo may send it again.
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
  const changes = seasonLogChangesOf(
    await c.req.json().catch(() => null),
    c.env.BREVO_LIST_ID
  )
  if (changes === undefined) return c.json({ error: 'invalid webhook' }, 400)
  if (changes.length > 0) {
    const connection = await connect(databaseUrlOf(c.env))
    try {
      await connection.asSeasonLog((tx) => applySeasonLogChanges(tx, changes))
    } finally {
      c.executionCtx.waitUntil(connection.close())
    }
  }
  return c.json({ received: true })
}
