import type { Context } from 'hono'

import { log } from '@/domain/platform/log'

import { answerMe } from './account'
import { asSignedInAthlete, SERVICE, type V1 } from './requests'

// RevenueCat named no wait.
const RETRY_AFTER_SECONDS = 60

/** Has the signed-in Athlete's Entitlement read at RevenueCat now, then answers as /v1/me does, so a purchase counts at once. */
export const refreshMyEntitlement = async (c: Context<V1>) => {
  const athleteId = await asSignedInAthlete(
    c,
    async (athlete) => athlete.athleteId
  )
  const refresh = await c.env.ENTITLEMENTS.refresh(athleteId)
  if (refresh.outcome !== 'unavailable') return answerMe(c)
  log({
    service: SERVICE,
    event: 'entitlement unknown',
    reason: 'revenuecat unavailable',
  })
  return c.json({ error: 'unavailable' }, 503, {
    'Retry-After': String(refresh.retryAfterSeconds ?? RETRY_AFTER_SECONDS),
  })
}
