import { routePath } from 'hono/route'
import { Athlete, ErasedAccount, ErasureRefusal } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import type { Context } from 'hono'

import {
  athleteOfUser,
  currentAthlete,
  entitlementOf,
  recordHistory,
} from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { ClaudeRefused } from '@/domain/erasure'
import { messageIdFor, recordMessage } from '@/domain/outbox'
import {
  ClerkRefused,
  ClerkWebhookSecretMalformed,
  clerkWebhookOf,
  deleteClerkUser,
  verifiedAddressesOf,
} from '@/domain/platform/clerk'
import { launchSettingsOf } from '@/domain/platform/launch'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import {
  type ApiEnv,
  asSignedInAthlete,
  databaseUrlOf,
  nudgeRelay,
  SERVICE,
  type V1,
  withConnection,
} from './requests'
import { isoInstant } from '@/domain/platform/time-zone'

export const answerMe = async (c: Context<V1>) => {
  const { athlete, entitlement } = await asSignedInAthlete(
    c,
    async (scope) => ({
      athlete: await currentAthlete(scope),
      entitlement: await entitlementOf(scope, launchSettingsOf(c.env)),
    })
  )
  return c.json(
    Athlete.parse({
      id: athlete.id,
      synthetic: athlete.synthetic,
      createdAt: isoInstant(athlete.createdAt),
      entitlement,
    })
  )
}

// The service named no wait, so the Athlete is asked to try again after a minute; a batch being cancelled has ended by then.
const RETRY_AFTER_SECONDS = 60

const unavailable = (
  c: Context<V1>,
  retryAfterSeconds: number = RETRY_AFTER_SECONDS
) =>
  c.json(ErasureRefusal.parse({ error: 'unavailable' }), 503, {
    'Retry-After': String(retryAfterSeconds),
  })

const clerkFailed = (
  c: Context<V1>,
  failure:
    | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }
    | { readonly outcome: 'refused'; readonly status: number }
) => {
  if (failure.outcome === 'unavailable') {
    log({
      service: SERVICE,
      event: 'erasure delayed',
      reason: 'clerk unavailable',
    })
    return unavailable(c, failure.retryAfterSeconds)
  }
  // A refusal is TrainWise's fault, such as a revoked key, so it is reported; the status names no one.
  log({
    service: SERVICE,
    event: 'erasure failed',
    reason: `clerk refused ${failure.status}`,
  })
  Sentry.captureException(new ClerkRefused(failure.status), {
    contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
  })
  return unavailable(c)
}

/*
 * Erases the signed-in person's account, as domain/erasure/README.md
 * describes: the token is revoked, or kept to revoke later, and every row deleted in the jobs Worker,
 * then the User is deleted at Clerk. Each step done twice changes nothing,
 * so after any failure the same request finishes it. It never makes an
 * Athlete, so a retry after the rows are gone goes straight to Clerk.
 */
export const eraseAccount = async (c: Context<V1>) => {
  const userId = c.var.session.userId
  const athleteNow = () =>
    withConnection(c, (connection) => connection.asUser(userId, athleteOfUser))
  const athlete = await athleteNow()
  if (athlete?.synthetic === true)
    return c.json(ErasureRefusal.parse({ error: 'synthetic athlete' }), 403)
  const clerkSettings = {
    apiUrl: c.env.CLERK_API_URL,
    secretKey: c.env.CLERK_SECRET_KEY,
  }
  if (athlete !== undefined) {
    // Read while Clerk still has them, since support email is found by the address it came from.
    const known = await verifiedAddressesOf(clerkSettings, userId)
    if (known.outcome !== 'found') return clerkFailed(c, known)
    const erasure = await c.env.ERASURE.erase(
      athlete.id,
      userId,
      known.addresses
    )
    if (erasure.outcome === 'unavailable') {
      if (erasure.refused === undefined)
        log({
          service: SERVICE,
          event: 'erasure delayed',
          reason: `${erasure.waitingOn} unavailable`,
        })
      else {
        // As Clerk's refusal is: TrainWise's fault, reported, and the Athlete asked to try again; the status names no one.
        log({
          service: SERVICE,
          event: 'erasure failed',
          reason: `anthropic refused ${erasure.refused}`,
        })
        Sentry.captureException(new ClaudeRefused(erasure.refused), {
          contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
        })
      }
      return unavailable(c, erasure.retryAfterSeconds)
    }
    // Deleting the User at Clerk cannot be undone, so it waits until nothing of theirs is left here.
    if ((await athleteNow()) !== undefined) {
      log({ service: SERVICE, event: 'erasure delayed', reason: 'rows left' })
      return unavailable(c)
    }
  }
  const clerk = await deleteClerkUser(clerkSettings, userId)
  if (clerk.outcome !== 'deleted') return clerkFailed(c, clerk)
  log({ service: SERVICE, event: 'account erased' })
  return c.json(ErasedAccount.parse({ status: 'erased' }))
}
/*
 * Asks the jobs Worker to erase the account of a User deleted at Clerk, in
 * one transaction with finding their Athlete. The message is named after the
 * Athlete, so asking twice records it once.
 */
const askToErase = async (
  c: Context<{ Bindings: ApiEnv }>,
  userId: string
): Promise<'asked' | 'nothing to erase' | 'synthetic athlete'> => {
  const connection = await connect(databaseUrlOf(c.env), {
    relay: () => nudgeRelay(c),
  })
  try {
    return await connection.asUser(userId, async (user) => {
      const athlete = await athleteOfUser(user)
      if (athlete === undefined) return 'nothing to erase'
      if (athlete.synthetic) return 'synthetic athlete'
      await recordMessage(user.forAthlete(athlete.id), {
        type: 'erase account',
        payload: { userId },
        id: messageIdFor(`erase-account:${athlete.id}`),
      })
      return 'asked'
    })
  } finally {
    await connection.close()
  }
}

/*
 * Adds a sign-in to the Athlete's history. A User may have no
 * Athlete yet at sign-up, whose own time is when the Athlete was made, and
 * has none once erased: neither is recorded, nor gets an Athlete here.
 */
const recordSignIn = async (
  c: Context<{ Bindings: ApiEnv }>,
  userId: string,
  at: Date
): Promise<'sign-in recorded' | 'sign-in skipped'> => {
  const connection = await connect(databaseUrlOf(c.env))
  try {
    return await connection.asUser(userId, async (user) => {
      const athlete = await athleteOfUser(user)
      if (athlete === undefined) return 'sign-in skipped'
      await recordHistory(user.forAthlete(athlete.id), [
        { kind: 'signed in', happenedAt: at },
      ])
      return 'sign-in recorded'
    })
  } finally {
    await connection.close()
  }
}

/*
 * Clerk's webhooks, through Svix: a sign-in is added to the history, and a User deleted outside the app, such as in
 * Clerk's dashboard, is erased as Delete my account erases one, without
 * deleting them at Clerk, which already has. The jobs Worker erases them from
 * the outbox, retrying while a service it deletes from is unavailable, so the webhook
 * answers once that is asked for, since Svix gives up on an endpoint that
 * keeps failing, and a second delivery changes nothing.
 */
export const clerkWebhook = async (c: Context<{ Bindings: ApiEnv }>) => {
  const webhook = await clerkWebhookOf(
    c.req.raw,
    c.env.CLERK_WEBHOOK_SIGNING_SECRET
  )
  if (webhook.outcome === 'misconfigured') {
    // Every webhook fails until someone sets the right secret, so it is reported, and Svix keeps trying.
    log({
      service: SERVICE,
      event: 'webhook failed',
      reason: 'secret malformed',
    })
    Sentry.captureException(new ClerkWebhookSecretMalformed(), {
      contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
    })
    return c.json({ error: 'internal' }, 500)
  }
  if (webhook.outcome === 'refused') {
    log({ service: SERVICE, event: 'webhook refused', route: routePath(c) })
    return c.json({ error: 'unauthorized' }, 401)
  }
  if (webhook.outcome === 'ignored') return c.json({ received: true })
  if (webhook.outcome === 'signed in') {
    log({
      service: SERVICE,
      event: await recordSignIn(c, webhook.userId, webhook.at),
    })
    return c.json({ received: true })
  }
  const asked = await askToErase(c, webhook.userId)
  // A Synthetic Athlete is seeded for demos, so it is kept, as Delete my account keeps it.
  log({
    service: SERVICE,
    event: asked === 'asked' ? 'erasure asked' : 'erasure skipped',
    reason: asked === 'asked' ? 'clerk deleted' : asked,
  })
  return c.json({ received: true })
}
