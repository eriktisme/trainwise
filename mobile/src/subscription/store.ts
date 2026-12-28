import { Athlete } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import Constants from 'expo-constants'
import { Platform } from 'react-native'
import Purchases, {
  type CustomerInfo,
  INTRO_ELIGIBILITY_STATUS,
  type PurchasesOffering,
  type PurchasesPackage,
} from 'react-native-purchases'

import { callApi } from '@/api/client'
import { testOffline } from '@/api/test-offline'

import { billed, type Offer, type PricedPlan } from './offer'
import {
  type Bought,
  failureOf,
  isAlreadyBought,
  purchaseFailure,
} from './outcome'

const ENTITLEMENT = 'trainwise'

const FAKE_URL: unknown = Constants.expoConfig?.extra?.revenueCatUrl

// A development build always buys from the fake, whose word the local API takes; the real one would never reach it.
const apiKey = __DEV__
  ? 'appl_local_only'
  : process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY

export type Failure = 'offline' | 'failed'

let athleteId: string | undefined
let known: Promise<Failure | undefined> | undefined
// One at a time, so a slow answer for whoever signed out never lands after the next person's.
let last: Promise<unknown> = Promise.resolve()

const switchTo = async (id: string, key: string): Promise<void> => {
  try {
    await Purchases.logIn(id)
  } catch (error) {
    if (failureOf(error) === 'offline') throw error
    // logIn names the last Athlete too, whom RevenueCat refuses once erased; configuring again names only this one, as a restart does.
    Purchases.configure({ apiKey: key, appUserID: id })
  }
}

const identify = async (): Promise<Failure | undefined> => {
  if (Platform.OS !== 'ios' || !apiKey) return 'failed'
  const me = await callApi('/v1/me', Athlete)
  if (!me.ok) return me.reason === 'offline' ? 'offline' : 'failed'
  const { id } = me.data
  if (athleteId === undefined) {
    // The SDK logs with console.error, also for what the app answers itself, such as no signal or an erased Athlete's ID.
    Purchases.setLogHandler(() => undefined)
    if (__DEV__ && typeof FAKE_URL === 'string')
      await Purchases.setProxyURL(FAKE_URL)
    Purchases.configure({ apiKey, appUserID: id })
  } else if (athleteId !== id) await switchTo(id, apiKey)
  athleteId = id
  return undefined
}

/** Ties the store to the signed-in Athlete, once; asked again after a failure. */
export const identified = (): Promise<Failure | undefined> => {
  if (known !== undefined) return known
  const asked: Promise<Failure | undefined> = last
    .then(identify)
    .catch((error: unknown): Failure => {
      if (failureOf(error) === 'offline') return 'offline'
      Sentry.captureException(error)
      return 'failed'
    })
    .then((failure) => {
      if (failure !== undefined && known === asked) known = undefined
      return failure
    })
  known = asked
  last = asked
  return asked
}

/**
 * Forgets who is signed in, so the next person is tied to the store before
 * anything is bought. The SDK keeps the last Athlete until then: its logOut
 * would make an anonymous customer, and RevenueCat's advice for an app with
 * only its own IDs is logIn with the next one, which moves no purchases.
 */
export const forgetAthlete = (): void => {
  known = undefined
}

const pricedPlan = (
  id: PricedPlan['id'],
  { product }: PurchasesPackage
): PricedPlan => ({
  id,
  price: product.priceString,
  perMonth:
    id === 'yearly' ? (product.pricePerMonthString ?? undefined) : undefined,
})

const packagesOf = ({ annual, monthly }: PurchasesOffering) => [
  ...(annual === null ? [] : [{ id: 'yearly' as const, pack: annual }]),
  ...(monthly === null ? [] : [{ id: 'monthly' as const, pack: monthly }]),
]

const offeringNamed = async (
  name: string
): Promise<PurchasesOffering | undefined> =>
  (await Purchases.getOfferings()).all[name]

/** What an offering sells now, priced by the store. */
export const loadOffer = async (offering: string): Promise<Offer | Failure> => {
  if (testOffline()) return 'offline'
  const failure = await identified()
  if (failure !== undefined) return failure
  try {
    const found = await offeringNamed(offering)
    const packages = found === undefined ? [] : packagesOf(found)
    if (packages.length === 0) return 'failed'
    const ids = packages.map(({ pack }) => pack.product.identifier)
    const eligible =
      await Purchases.checkTrialOrIntroductoryPriceEligibility(ids)
    return {
      plans: packages.map(({ id, pack }) => pricedPlan(id, pack)),
      // Apple gives one trial to an Apple Account, whichever TrainWise account it was for.
      trial: ids.every(
        (id) =>
          eligible[id]?.status ===
          INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE
      ),
    }
  } catch (error) {
    if (failureOf(error) === 'offline') return 'offline'
    Sentry.captureException(error)
    return 'failed'
  }
}

const isEntitled = ({ entitlements }: CustomerInfo): boolean =>
  entitlements.active[ENTITLEMENT] !== undefined

const settled = async (work: () => Promise<Bought>): Promise<Bought> => {
  const failure = await identified()
  if (failure !== undefined) return failure
  try {
    return await work()
  } catch (error) {
    const outcome = failureOf(error)
    if (outcome === 'failed') Sentry.captureException(error)
    return outcome
  }
}

/** Brings back a subscription this Apple Account already has. */
export const restore = async (): Promise<Bought> => {
  const outcome = await settled(async () =>
    isEntitled(await Purchases.restorePurchases())
      ? 'bought'
      : 'nothing to restore'
  )
  return outcome === 'failed' ? 'not restored' : outcome
}

/** Buys a plan in the store's own sheet. Bought is only the store's word: access waits for TrainWise's. */
export const buy = (
  offering: string,
  plan: PricedPlan['id']
): Promise<Bought> =>
  settled(async () => {
    const found = await offeringNamed(offering)
    const pack = found && packagesOf(found).find(({ id }) => id === plan)?.pack
    if (pack === undefined) return 'failed'
    try {
      await Purchases.purchasePackage(pack)
    } catch (error) {
      if (isAlreadyBought(error)) return restore()
      const outcome = purchaseFailure(error)
      if (outcome === 'unclear' || outcome === 'failed')
        Sentry.captureException(error)
      return outcome
    }
    return 'bought'
  })

/** Sends what this Apple Account bought to RevenueCat again, without a question from Apple, and says whether there is a subscription. */
export const checkAgain = (): Promise<Bought> =>
  settled(async () => {
    try {
      const { customerInfo } = await Purchases.syncPurchasesForResult()
      return isEntitled(customerInfo) ? 'bought' : 'nothing to restore'
    } catch (error) {
      return purchaseFailure(error)
    }
  }).then((outcome) =>
    outcome === 'failed' || outcome === 'offline' ? 'unclear' : outcome
  )

/** What the running trial turns into, such as "€129.99 a year"; undefined while the store cannot say. */
export const trialPrice = async (): Promise<string | undefined> => {
  if ((await identified()) !== undefined) return undefined
  try {
    const { entitlements } = await Purchases.getCustomerInfo()
    const productId = entitlements.active[ENTITLEMENT]?.productIdentifier
    const offerings = Object.values((await Purchases.getOfferings()).all)
    const sold = offerings
      .flatMap(packagesOf)
      .find(({ pack }) => pack.product.identifier === productId)
    return sold && billed(pricedPlan(sold.id, sold.pack))
  } catch {
    return undefined
  }
}
