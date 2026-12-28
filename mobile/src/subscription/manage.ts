import * as Sentry from '@sentry/react-native'
import { Linking, Platform } from 'react-native'
import Purchases from 'react-native-purchases'

import type { EntitlementRow } from './entitlement'
import { asAthlete } from './store'

type Store = EntitlementRow['store']

/** How opening a store's page or asking for a refund ended. */
export type Managed = 'opened' | 'refund asked' | 'cancelled' | 'failed'

interface StorePages {
  readonly subscriptions: string
  readonly refunds: string
}

const PAGES: Partial<Record<NonNullable<Store>, StorePages>> = {
  'app store': {
    subscriptions: 'https://apps.apple.com/account/subscriptions',
    refunds: 'https://reportaproblem.apple.com',
  },
  'play store': {
    subscriptions: 'https://play.google.com/store/account/subscriptions',
    refunds: 'https://support.google.com/googleplay/workflow/9813244',
  },
}

const pagesOf = (store: Store) => (store === null ? undefined : PAGES[store])

const open = async (url: string | null | undefined): Promise<Managed> => {
  if (url == null) return 'failed'
  try {
    await Linking.openURL(url)
    return 'opened'
  } catch (error) {
    Sentry.captureException(error)
    return 'failed'
  }
}

// RevenueCat knows the page of the store it was bought in, whichever phone this is.
const managementUrl = async (): Promise<string | null> => {
  try {
    if ((await asAthlete()) !== undefined) return null
    return (await Purchases.getCustomerInfo()).managementURL
  } catch {
    return null
  }
}

/** Opens the subscription in the store it was bought in, where it is changed, paid and cancelled. */
export const openInStore = async (store: Store): Promise<Managed> =>
  open((await managementUrl()) ?? pagesOf(store)?.subscriptions)

const requestRefund = async (): Promise<Managed> => {
  const { REFUND_REQUEST_STATUS } = Purchases
  try {
    if ((await asAthlete()) !== undefined) return 'failed'
    switch (await Purchases.beginRefundRequestForActiveEntitlement()) {
      case REFUND_REQUEST_STATUS.SUCCESS:
        return 'refund asked'
      case REFUND_REQUEST_STATUS.USER_CANCELLED:
        return 'cancelled'
      default:
        return 'failed'
    }
  } catch {
    return 'failed'
  }
}

/** Asks for a refund in Apple's own sheet, or on the store's page where there is no sheet, as for Google Play. */
export const askRefund = async (store: Store): Promise<Managed> => {
  const asked =
    store === 'app store' && Platform.OS === 'ios'
      ? await requestRefund()
      : 'failed'
  return asked === 'failed' ? open(pagesOf(store)?.refunds) : asked
}
