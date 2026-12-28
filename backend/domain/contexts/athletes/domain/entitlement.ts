import type { EntitlementKind, EntitlementStore } from '@repo/contracts'

/** What RevenueCat says of an Athlete's Entitlement at one moment. */
export interface EntitlementRead {
  readonly active: boolean
  readonly endsAt: Date | null
  readonly kind: EntitlementKind | null
  readonly productId: string | null
  readonly store: EntitlementStore | null
  readonly renews: boolean
  /** A trial is running; RevenueCat does not show one that ended. */
  readonly onTrial: boolean
}

/** One of the Athlete's subscriptions that carries the Entitlement, a granted one included. */
export interface EntitledSubscription {
  readonly givesAccess: boolean
  readonly status: string
  readonly store: string
  readonly productId: string | null
  readonly periodEndsAt: Date | null
  readonly renewal: string
}

/** The Billing Grace Period set in App Store Connect, as step 8i of first_deploy.md says. */
export const GRACE_PERIOD_DAYS = 16

const DAY_MS = 24 * 60 * 60 * 1000

const RENEWING = ['will_renew', 'will_change_product', 'has_already_renewed']

const kindOf = ({ status, store }: EntitledSubscription): EntitlementKind => {
  if (store === 'promotional') return 'granted'
  if (status === 'trialing') return 'trial'
  return status === 'in_grace_period' ? 'grace period' : 'paid'
}

const storeOf = (store: string): EntitlementStore | null => {
  if (store === 'promotional') return null
  if (store === 'app_store') return 'app store'
  return store === 'play_store' ? 'play store' : 'other'
}

const endOf = ({ periodEndsAt }: EntitledSubscription): number =>
  periodEndsAt?.getTime() ?? 0

// A bought one before a granted one, then the one that lasts longest, so the store the Athlete manages it in shows.
const mostTelling = (
  subscriptions: readonly EntitledSubscription[]
): EntitledSubscription | undefined =>
  subscriptions.toSorted(
    (a, b) =>
      Number(a.store === 'promotional') - Number(b.store === 'promotional') ||
      endOf(b) - endOf(a)
  )[0]

/**
 * The Entitlement from the Athlete's subscriptions that carry it.
 * `accessEndsAt` is when RevenueCat says access through any of them ends:
 * null for one with no end, undefined when it names none.
 */
export const entitlementFrom = (
  subscriptions: readonly EntitledSubscription[],
  accessEndsAt: Date | null | undefined,
  readAt: Date
): EntitlementRead => {
  const giving = mostTelling(
    subscriptions.filter(({ givesAccess }) => givesAccess)
  )
  const onTrial = subscriptions.some(({ status }) => status === 'trialing')
  if (giving === undefined) {
    const last = mostTelling(subscriptions)
    return {
      active: false,
      // A refund ends access before the period it paid for would have.
      endsAt:
        last?.periodEndsAt == null
          ? null
          : new Date(Math.min(endOf(last), readAt.getTime())),
      kind: null,
      productId: last?.productId ?? null,
      store: last === undefined ? null : storeOf(last.store),
      renews: false,
      onTrial,
    }
  }
  const kind = kindOf(giving)
  const endsAt = accessEndsAt === undefined ? giving.periodEndsAt : accessEndsAt
  return {
    active: true,
    // RevenueCat's docs do not say its end counts the grace period, so one already past is put where the store's ends.
    endsAt:
      kind === 'grace period' && endsAt !== null && endsAt <= readAt
        ? new Date(endOf(giving) + GRACE_PERIOD_DAYS * DAY_MS)
        : endsAt,
    kind,
    productId: giving.productId,
    store: storeOf(giving.store),
    renews: RENEWING.includes(giving.renewal),
    onTrial,
  }
}
