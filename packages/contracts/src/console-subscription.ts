import type { Entitlement, EntitlementBilling } from './entitlements'

/** One side's account of the subscription, as it stands now: past its end and the store's leeway it is not active. */
export interface ConsoleEntitlement extends Pick<
  Entitlement,
  'active' | 'endsAt' | 'kind' | 'store' | 'renews'
> {
  /** Null for a granted one, with none, and for a product TrainWise does not know. */
  readonly billing: EntitlementBilling | null
}

/** What decides whether the Athlete has access: their own stored Entitlement, or what TrainWise gives without RevenueCat; `none` when nothing stored ever gave any, though RevenueCat may know of some. */
export type AccessFrom = 'own' | 'free before launch' | 'synthetic' | 'none'

/** Whether the Athlete may use all of TrainWise now, and why. */
export interface ConsoleAccess {
  readonly active: boolean
  readonly from: AccessFrom
  /** When it ends, or ended, as an ISO time; null with no end, and when it never began. */
  readonly endsAt: string | null
}

/** What TrainWise and RevenueCat tell differently; `access` stands alone, since the rest follows from it. */
export type EntitlementDifference =
  | 'access'
  | 'end'
  | 'kind'
  | 'store'
  | 'billing'
  | 'renewal'

/** What RevenueCat answered while the tab opened. Only `read` can hold a difference: no answer says nothing about who is right. */
export type RevenueCatNow =
  | {
      readonly outcome: 'read'
      readonly entitlement: ConsoleEntitlement
      /** Bought in a store's test environment, so nobody paid; it gives access like any other. */
      readonly sandbox: boolean
      readonly differences: readonly EntitlementDifference[]
    }
  | { readonly outcome: 'customer not found' }
  | {
      readonly outcome: 'unavailable'
      readonly why: RevenueCatSilence
      readonly retryAfterSeconds?: number
    }
  /** A fault of TrainWise's own, such as a revoked key, already reported. */
  | { readonly outcome: 'failed' }
  /** A Synthetic Athlete has no subscription, so nobody asks. */
  | { readonly outcome: 'not asked' }

/** Why RevenueCat gave no answer: it failed or was out of reach, took too long, or turned the request away for now. */
export type RevenueCatSilence = 'down' | 'slow' | 'busy'

/** What an Athlete's Subscription tab shows. */
export interface SubscriptionTab {
  readonly access: ConsoleAccess
  /** What TrainWise stored; null before it stored anything. */
  readonly stored:
    | (ConsoleEntitlement & {
        /** When RevenueCat was asked, as an ISO time; null when a purchase was announced and never read. */
        readonly readAt: string | null
      })
    | null
  /** Its end has passed within the hour a store gets to renew it, so it still gives access and no difference counts. */
  readonly renewalDue: boolean
  readonly hadTrial: boolean
  readonly revenueCat: RevenueCatNow
  /** This month's spend on the model, as the check on the Coach counts it. */
  readonly spend: {
    /** In millionths of a dollar, with the most any running call may cost. */
    readonly spentMicros: number
    readonly capMicros: number
    /** The first day of the next month, in UTC, as YYYY-MM-DD. */
    readonly resetsOn: string
  }
}
