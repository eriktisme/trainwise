import type { EntitlementRead } from './entitlement'

/** What the history of an account may say happened; the table's check constraint repeats each list here. */
export const HISTORY_KINDS = [
  'signed in',
  'connection made',
  'connection lost',
  'connection removed',
  'subscription started',
  'subscription renewed',
  'subscription plan changed',
  'subscription renewal off',
  'subscription renewal on',
  'subscription ended',
  'delivery sent',
  'delivery failed',
] as const

export type HistoryKind = (typeof HISTORY_KINDS)[number]

export const HISTORY_PROVIDERS = ['intervals.icu', 'hevy'] as const

export type HistoryProvider = (typeof HISTORY_PROVIDERS)[number]

export const HISTORY_FAILURES = [
  'unreachable',
  'no calendar access',
  'not connected',
  'routine limit',
] as const

export type HistoryFailure = (typeof HISTORY_FAILURES)[number]

export type SubscriptionKind = Extract<HistoryKind, `subscription ${string}`>

/** One thing to add to the history. Left without `happenedAt`, it happens as it is recorded. */
export type HistoryEntry =
  | { readonly kind: 'signed in'; readonly happenedAt: Date }
  | {
      readonly kind: Extract<HistoryKind, `connection ${string}`>
      readonly provider: HistoryProvider
      readonly happenedAt?: Date
    }
  | {
      readonly kind: SubscriptionKind
      /** Null when RevenueCat does not say, so the time TrainWise learned it is never taken for it. */
      readonly happenedAt: Date | null
      /** When RevenueCat was asked. */
      readonly recordedAt: Date
    }
  | {
      readonly kind: 'delivery sent' | 'delivery failed'
      readonly provider: HistoryProvider
      readonly failure: HistoryFailure | null
      /** The day the Delivery is for. */
      readonly deliveryDate: string
    }

type Held = Pick<
  EntitlementRead,
  'active' | 'storePeriodEndsAt' | 'kind' | 'store' | 'billing' | 'renews'
>

// Days TrainWise granted have no store, and are no subscription.
const isSubscribed = ({ active, store }: Held) => active && store !== null

/*
 * When a subscription ended. Access through granted days may have outlasted
 * it, so its own period's end counts when that came first. An end at the read
 * itself is one that came early, such as a refund's, whose own time
 * RevenueCat does not give.
 */
const endedBefore = (
  readAt: Date,
  before: Held,
  now: Held,
  accessEndedAt: Date | null
): Date | null => {
  if (now.active || accessEndedAt === null) return null
  const periodEndsAt =
    before.kind === 'grace period' ? null : now.storePeriodEndsAt
  const endedAt =
    periodEndsAt !== null && periodEndsAt < accessEndedAt
      ? periodEndsAt
      : accessEndedAt
  return endedAt < readAt ? endedAt : null
}

/**
 * What changed in the Athlete's subscription between the stored Entitlement
 * and the one RevenueCat gave at `readAt`, so the same answer read twice
 * changes nothing. `accessEndedAt` is when the stored access ended, once it has.
 */
export const subscriptionChanges = (
  before: Held,
  now: Held & Pick<EntitlementRead, 'periodStartsAt'>,
  accessEndedAt: Date | null,
  readAt: Date
): Extract<HistoryEntry, { readonly kind: SubscriptionKind }>[] => {
  const change = (kind: SubscriptionKind, happenedAt: Date | null) => ({
    kind,
    happenedAt,
    recordedAt: readAt,
  })
  if (!isSubscribed(before))
    return isSubscribed(now)
      ? [change('subscription started', now.periodStartsAt)]
      : []
  if (!isSubscribed(now))
    return [
      change(
        'subscription ended',
        endedBefore(readAt, before, now, accessEndedAt)
      ),
    ]
  // Never in a grace period, with nothing paid, nor for a row stored before its period's end was.
  const isNewPeriod =
    now.kind !== 'grace period' &&
    before.storePeriodEndsAt !== null &&
    now.storePeriodEndsAt !== null &&
    now.storePeriodEndsAt > before.storePeriodEndsAt
  const startedAt = isNewPeriod ? now.periodStartsAt : null
  // Null for a product TrainWise does not know, which says nothing of a change.
  const isOtherPlan =
    before.billing !== null &&
    now.billing !== null &&
    before.billing !== now.billing
  return [
    ...(isOtherPlan ? [change('subscription plan changed', startedAt)] : []),
    ...(isNewPeriod && !isOtherPlan
      ? [change('subscription renewed', startedAt)]
      : []),
    ...(before.renews === now.renews
      ? []
      : [
          change(
            now.renews ? 'subscription renewal on' : 'subscription renewal off',
            null
          ),
        ]),
  ]
}
