import { type Offering, OfferingAnswer } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import type { Context } from 'hono'
import { routePath } from 'hono/route'

import { ClerkRefused, isOnWaitlist } from '@/domain/platform/clerk'
import { launchSettingsOf } from '@/domain/platform/launch'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import { SERVICE, type V1 } from './requests'

// Clerk named no wait.
const RETRY_AFTER_SECONDS = 60

/*
 * Which offering the paywall shows. With Clerk out of reach it answers 503
 * rather than `default`, which would sell an Athlete from the waitlist their
 * first year at the full price.
 */
export const answerOffering = async (c: Context<V1>) => {
  const lookup = await isOnWaitlist(
    { apiUrl: c.env.CLERK_API_URL, secretKey: c.env.CLERK_SECRET_KEY },
    c.var.session.userId,
    launchSettingsOf(c.env).launchAt
  )
  if (lookup.outcome === 'unavailable' || lookup.outcome === 'refused') {
    const isRefused = lookup.outcome === 'refused'
    log({
      service: SERVICE,
      event: 'offering unknown',
      reason: isRefused
        ? `clerk refused ${lookup.status}`
        : 'clerk unavailable',
    })
    if (isRefused)
      Sentry.captureException(new ClerkRefused(lookup.status), {
        contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
      })
    const wait = isRefused ? undefined : lookup.retryAfterSeconds
    return c.json({ error: 'unavailable' }, 503, {
      'Retry-After': String(wait ?? RETRY_AFTER_SECONDS),
    })
  }
  const offering: Offering =
    lookup.outcome === 'on waitlist' ? 'waitlist' : 'default'
  return c.json(OfferingAnswer.parse({ offering }))
}
