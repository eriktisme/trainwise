import type { EntitlementRead } from './entitlement'

/** What the history of an account may say happened; the table's check constraint repeats each list here. */
export const HISTORY_KINDS = [
  'signed in',
  'connection made',
  'connection lost',
  'connection removed',
  'subscription started',
  'subscription renewed',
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
  'active' | 'endsAt' | 'kind' | 'store' | 'renews'
>

// Days TrainWise granted have no store, and are no subscription.
const isSubscribed = ({ active, store }: Held) => active && store !== null

/**
 * What changed in the Athlete's subscription between the stored Entitlement
 * and the one replacing it, so the same answer read twice changes nothing.
 */
export const subscriptionChanges = (
  before: Held,
  now: Held & Pick<EntitlementRead, 'periodStartsAt'>,
  /** When the stored access ended, once it has. */
  endedAt: Date | null
): Extract<HistoryEntry, { readonly kind: SubscriptionKind }>[] => {
  if (!isSubscribed(before))
    return isSubscribed(now)
      ? [{ kind: 'subscription started', happenedAt: now.periodStartsAt }]
      : []
  if (!isSubscribed(now))
    return [
      { kind: 'subscription ended', happenedAt: now.active ? null : endedAt },
    ]
  // A grace period moves the end too, with nothing paid.
  const isRenewed =
    now.kind !== 'grace period' &&
    before.endsAt !== null &&
    now.endsAt !== null &&
    now.endsAt > before.endsAt
  return [
    ...(isRenewed
      ? [
          {
            kind: 'subscription renewed' as const,
            happenedAt: now.periodStartsAt,
          },
        ]
      : []),
    ...(before.renews === now.renews
      ? []
      : [
          {
            kind: now.renews
              ? ('subscription renewal on' as const)
              : ('subscription renewal off' as const),
            happenedAt: null,
          },
        ]),
  ]
}
