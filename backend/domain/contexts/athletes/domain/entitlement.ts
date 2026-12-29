import {
  type ConsoleEntitlement,
  type Entitlement,
  type EntitlementBilling,
  type EntitlementDifference,
  endHasPassed,
  type EntitlementKind,
  type EntitlementStore,
} from '@repo/contracts'

/** What RevenueCat says of an Athlete's Entitlement at one moment. */
export interface EntitlementRead {
  readonly active: boolean
  readonly endsAt: Date | null
  /** When the period being paid for began, a trial's included; null when RevenueCat does not say, as of one the store renewed ahead of time. */
  readonly periodStartsAt: Date | null
  /** The end of the last period the store was paid for, which granted days beside it do not move; null for a granted one, and with none. */
  readonly storePeriodEndsAt: Date | null
  readonly kind: EntitlementKind | null
  readonly productId: string | null
  readonly billing: EntitlementBilling | null
  readonly store: EntitlementStore | null
  readonly renews: boolean
  /** A trial is running; RevenueCat does not show one that ended. */
  readonly onTrial: boolean
  /** Bought in a store's test environment; shown to support, never stored. */
  readonly sandbox: boolean
}

/** One of the Athlete's subscriptions that carries the Entitlement, a granted one included. */
export interface EntitledSubscription {
  readonly givesAccess: boolean
  readonly status: string
  readonly store: string
  readonly sandbox: boolean
  readonly productId: string | null
  readonly billing: EntitlementBilling | null
  /** The end of the last period paid for, which is the next one's once the store has renewed ahead of time. */
  readonly periodEndsAt: Date | null
  /** The start of the current period, even once the store has renewed ahead of time. */
  readonly periodStartsAt: Date | null
  readonly renewal: string
}

/** The Billing Grace Period set in App Store Connect, as step 8i of first_deploy.md says. */
export const GRACE_PERIOD_DAYS = 16

const DAY_MS = 24 * 60 * 60 * 1000

const RENEWED_EARLY = 'has_already_renewed'

const RENEWING = ['will_renew', 'will_change_product', RENEWED_EARLY]

const kindOf = ({
  status,
  store,
  renewal,
}: EntitledSubscription): EntitlementKind => {
  if (store === 'promotional') return 'granted'
  if (status === 'trialing') return renewal === RENEWED_EARLY ? 'paid' : 'trial'
  return status === 'in_grace_period' ? 'grace period' : 'paid'
}

const storeOf = (store: string): EntitlementStore | null => {
  if (store === 'promotional') return null
  if (store === 'app_store') return 'app store'
  return store === 'play_store' ? 'play store' : 'other'
}

// The store may charge a day before the next period starts, and RevenueCat's end of access may still be the old one's.
const accessEndOf = (
  { renewal, periodEndsAt }: EntitledSubscription,
  accessEndsAt: Date | null | undefined
): Date | null => {
  if (accessEndsAt === undefined) return periodEndsAt
  return renewal === RENEWED_EARLY &&
    accessEndsAt !== null &&
    periodEndsAt !== null &&
    periodEndsAt > accessEndsAt
    ? periodEndsAt
    : accessEndsAt
}

const storePeriodEndOf = ({
  store,
  periodEndsAt,
}: EntitledSubscription): Date | null =>
  store === 'promotional' ? null : periodEndsAt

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
      periodStartsAt: null,
      storePeriodEndsAt: last === undefined ? null : storePeriodEndOf(last),
      kind: null,
      productId: last?.productId ?? null,
      billing: last?.billing ?? null,
      store: last === undefined ? null : storeOf(last.store),
      renews: false,
      onTrial,
      sandbox: last?.sandbox ?? false,
    }
  }
  const kind = kindOf(giving)
  const endsAt = accessEndOf(giving, accessEndsAt)
  return {
    active: true,
    // RevenueCat's docs do not say its end counts the grace period, so one already past is put where the store's ends.
    endsAt:
      kind === 'grace period' && endsAt !== null && endsAt <= readAt
        ? new Date(endOf(giving) + GRACE_PERIOD_DAYS * DAY_MS)
        : endsAt,
    periodStartsAt:
      giving.renewal === RENEWED_EARLY ? null : giving.periodStartsAt,
    storePeriodEndsAt: storePeriodEndOf(giving),
    kind,
    productId: giving.productId,
    billing: giving.billing,
    store: storeOf(giving.store),
    renews: RENEWING.includes(giving.renewal),
    onTrial,
    sandbox: giving.sandbox,
  }
}

type Lasting = Pick<
  Entitlement,
  'active' | 'endsAt' | 'kind' | 'store' | 'renews'
>

/** An Entitlement as it stands at `now`: one whose end and its leeway have passed is not active, whatever it said when it was read. */
export const standingAt = <Held extends Lasting>(
  held: Held,
  now: Date
): Held => {
  const active = held.active && !endHasPassed(held, now)
  return {
    ...held,
    active,
    kind: active ? held.kind : null,
    renews: active && held.renews,
  }
}

/** Whether what is stored has reached its end and gives access only for the leeway a store gets to renew it. */
export const isRenewalDue = (stored: Lasting, now: Date): boolean =>
  stored.endsAt !== null &&
  Date.parse(stored.endsAt) <= now.getTime() &&
  standingAt(stored, now).active

/**
 * What RevenueCat's answer, had at `now`, tells differently from what is
 * stored. Nothing differs in a store's leeway, when the renewal may be on
 * its way, nor in the details of two that both give no access. Compare what
 * is stored, never the access TrainWise gives itself, which RevenueCat does
 * not know of.
 */
export const differencesBetween = (
  stored: ConsoleEntitlement | null,
  read: ConsoleEntitlement,
  now: Date
): readonly EntitlementDifference[] => {
  if (stored !== null && isRenewalDue(stored, now)) return []
  const ours = stored === null ? null : standingAt(stored, now)
  const theirs = standingAt(read, now)
  if (ours === null || !ours.active) return theirs.active ? ['access'] : []
  if (!theirs.active) return ['access']
  const fields = {
    end: 'endsAt',
    kind: 'kind',
    store: 'store',
    billing: 'billing',
    renewal: 'renews',
  } as const
  return (['end', 'kind', 'store', 'billing', 'renewal'] as const).filter(
    (each) => ours[fields[each]] !== theirs[fields[each]]
  )
}
