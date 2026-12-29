import type {
  AuditWhy,
  ConsoleEntitlement,
  RevenueCatNow,
  SubscriptionTab,
} from '@repo/contracts'

import {
  differencesBetween,
  type EntitlementRead,
  entitlementStandingOf,
  isRenewalDue,
  type RevenueCatAnswer,
  standingAt,
} from '@/domain/contexts/athletes'
import { monthSpendOf } from '@/domain/contexts/coaching'
import type { ConsoleConnection } from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'
import { isoInstant } from '@/domain/platform/time-zone'

import { lookAt } from './look'

/** Asks RevenueCat about one Athlete and stores nothing; `failed` is a fault already reported. */
export type AskRevenueCat = (
  athleteId: string
) => Promise<RevenueCatAnswer | { readonly outcome: 'failed' }>

const shownRead = (read: EntitlementRead): ConsoleEntitlement => ({
  active: read.active,
  endsAt: read.endsAt === null ? null : isoInstant(read.endsAt),
  kind: read.kind,
  store: read.store,
  billing: read.billing,
  renews: read.renews,
})

const answeredAt = (
  answer:
    | Awaited<ReturnType<AskRevenueCat>>
    | { readonly outcome: 'not asked' },
  stored: ConsoleEntitlement | null,
  now: Date
): RevenueCatNow => {
  if (answer.outcome !== 'read') return answer
  const entitlement = shownRead(answer.entitlement)
  return {
    outcome: 'read',
    entitlement: standingAt(entitlement, now),
    sandbox: answer.entitlement.sandbox,
    differences: differencesBetween(stored, entitlement, now),
  }
}

/**
 * Opens the Subscription tab of an Athlete's page. RevenueCat is asked only
 * once the look is over and its line written: a look shares the User's lock,
 * which erasing their account waits for, and RevenueCat may take seconds.
 */
export const openSubscriptionTab = async (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string,
  launch: LaunchSettings,
  askRevenueCat: AskRevenueCat
): Promise<SubscriptionTab | null> => {
  const seen = await lookAt(
    connection,
    { ...why, operator, action: 'opened_subscription_tab', athleteId },
    async (scope) => {
      const now = new Date()
      const standing = await entitlementStandingOf(scope, launch, now)
      const { spentMicros, capMicros, resetsOn } = await monthSpendOf(
        scope,
        now
      )
      return { ...standing, spend: { spentMicros, capMicros, resetsOn } }
    }
  )
  if (seen === null) return null
  const { synthetic, access, spend } = seen
  const answer = synthetic
    ? ({ outcome: 'not asked' } as const)
    : await askRevenueCat(athleteId)
  // Both sides are judged at one moment, after the answer, so an end that passed meanwhile counts for both.
  const now = new Date()
  const { stored } = seen
  return {
    access,
    stored: stored === null ? null : standingAt(stored, now),
    renewalDue: stored !== null && isRenewalDue(stored, now),
    hadTrial:
      seen.hadTrial ||
      (answer.outcome === 'read' && answer.entitlement.onTrial),
    revenueCat: answeredAt(answer, stored, now),
    spend,
  }
}
