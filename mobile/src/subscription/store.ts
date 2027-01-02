import { Athlete, OfferingAnswer } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import Constants from 'expo-constants'
import { AppState, Linking, Platform } from 'react-native'
import Purchases, {
  type CustomerInfo,
  INTRO_ELIGIBILITY_STATUS,
  type PurchasesOffering,
  type PurchasesPackage,
} from 'react-native-purchases'

import { callApi } from '@/api/client'
import { gotNoAnswer, type NoAnswer } from '@/api/status'
import { testOffline } from '@/api/test-offline'

import { buyAs } from './customer'
import {
  billed,
  type Offer,
  type PricedPlan,
  redeemUrlOf,
  type WaitlistOffer,
} from './offer'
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

// The App Store's own number for the app; a development build opens a page that is not there.
const APP_STORE_ID = __DEV__
  ? '0000000000'
  : process.env.EXPO_PUBLIC_APP_STORE_ID

// StoreKit does not say what a code costs, so a promotional offer at the same price, made in step 8i of first_deploy.md, does.
const WAITLIST_PRICE = 'waitlist_first_year'

export type Failure = NoAnswer | 'failed'

const failureIn = (reason: string): Failure =>
  gotNoAnswer(reason) ? reason : 'failed'

let athleteId: string | undefined
let joinedWaitlist: boolean | undefined
let known: Promise<Failure | undefined> | undefined
// One at a time, so a slow answer for whoever signed out never lands after the next person's.
let last: Promise<unknown> = Promise.resolve()

const identify = async (): Promise<Failure | undefined> => {
  if (Platform.OS !== 'ios') return 'failed'
  if (!apiKey) throw new Error('This build has no RevenueCat key.')
  const me = await callApi('/v1/me', Athlete)
  if (!me.ok) return failureIn(me.reason)
  // The SDK logs with console.error, also for what the app answers itself, such as no connection.
  Purchases.setLogHandler(() => undefined)
  if (__DEV__ && typeof FAKE_URL === 'string')
    await Purchases.setProxyURL(FAKE_URL)
  await buyAs(Purchases, apiKey, me.data.id)
  athleteId = me.data.id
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
 * would make an anonymous customer.
 */
export const forgetAthlete = (): void => {
  known = undefined
  joinedWaitlist = undefined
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

// The SDK leaves out a package the offering does not have, though its type says null.
const packagesOf = ({ annual, monthly }: PurchasesOffering) => [
  ...(annual ? [{ id: 'yearly' as const, pack: annual }] : []),
  ...(monthly ? [{ id: 'monthly' as const, pack: monthly }] : []),
]

const offeringNamed = async (
  name: string
): Promise<PurchasesOffering | undefined> =>
  (await Purchases.getOfferings()).all[name]

const askOffering = async (): Promise<OfferingAnswer | Failure> => {
  const signedIn = known
  const answer = await callApi('/v1/offering', OfferingAnswer)
  if (!answer.ok) return failureIn(answer.reason)
  // An answer for whoever signed out meanwhile says nothing about the next person.
  if (known === signedIn)
    joinedWaitlist =
      answer.data.offering === 'waitlist' || answer.data.missedWaitlistOffer
  return answer.data
}

const soldIn = async (offering: OfferingAnswer['offering']) => {
  const found = await offeringNamed(offering)
  const packages = found === undefined ? [] : packagesOf(found)
  if (packages.length === 0)
    throw new Error(`RevenueCat sells nothing in ${offering}.`)
  const ids = packages.map(({ pack }) => pack.product.identifier)
  const eligible = Object.values(
    await Purchases.checkTrialOrIntroductoryPriceEligibility(ids)
  ).map(({ status }) => status)
  return { packages, eligible }
}

const {
  INTRO_ELIGIBILITY_STATUS_ELIGIBLE: ELIGIBLE,
  INTRO_ELIGIBILITY_STATUS_INELIGIBLE: INELIGIBLE,
} = INTRO_ELIGIBILITY_STATUS

/** The waitlist's first year, or undefined for an Apple Account that subscribed before, whose code Apple would refuse. */
const waitlistOffer = async (redeemUrl: string): Promise<Offer | undefined> => {
  const { packages, eligible } = await soldIn('waitlist')
  if (eligible.includes(INELIGIBLE)) return undefined
  const firstYear = packages
    .flatMap(({ pack }) => pack.product.discounts ?? [])
    .find(({ identifier }) => identifier === WAITLIST_PRICE)?.priceString
  if (firstYear === undefined)
    throw new Error('The App Store has no price for the waitlist offer.')
  return {
    plans: packages.map(({ id, pack }) => pricedPlan(id, pack)),
    trial: true,
    waitlist: { firstYear, redeemUrl },
  }
}

/** What TrainWise sells this Athlete now, priced by the store. */
export const loadOffer = async (): Promise<Offer | Failure> => {
  if (testOffline()) return 'offline'
  const failure = await identified()
  if (failure !== undefined) return failure
  const answer = await askOffering()
  if (typeof answer === 'string') return answer
  try {
    const redeemUrl = redeemUrlOf(answer, APP_STORE_ID)
    const waitlist =
      redeemUrl === undefined ? undefined : await waitlistOffer(redeemUrl)
    if (waitlist !== undefined) return waitlist
    const { packages, eligible } = await soldIn('default')
    return {
      plans: packages.map(({ id, pack }) => pricedPlan(id, pack)),
      // Apple gives one trial to an Apple Account, whichever TrainWise account it was for.
      trial: eligible.every((status) => status === ELIGIBLE),
      missedWaitlistOffer:
        answer.missedWaitlistOffer || redeemUrl !== undefined,
    }
  } catch (error) {
    if (failureOf(error) === 'offline') return 'offline'
    Sentry.captureException(error)
    return 'failed'
  }
}

const isEntitled = ({ entitlements }: CustomerInfo): boolean =>
  entitlements.active[ENTITLEMENT] !== undefined

/** Has the SDK act for the signed-in Athlete, or says why it cannot, or throws. Asked again before everything done in the store, since what is done as someone else cannot be undone. */
export const asAthlete = async (): Promise<Failure | undefined> => {
  const failure = await identified()
  if (failure === undefined && apiKey && athleteId !== undefined)
    await buyAs(Purchases, apiKey, athleteId)
  return failure
}

const settled = async (work: () => Promise<Bought>): Promise<Bought> => {
  try {
    const failure = await asAthlete()
    return failure ?? (await work())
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
  return outcome === 'failed' || outcome === 'offline'
    ? 'not restored'
    : outcome
}

/** Buys a plan in the store's own sheet. Bought is only the store's word: access waits for TrainWise's. */
export const buy = (plan: PricedPlan['id']): Promise<Bought> =>
  settled(async () => {
    const found = await offeringNamed('default')
    const pack = found && packagesOf(found).find(({ id }) => id === plan)?.pack
    if (pack === undefined) return 'failed'
    try {
      await Purchases.purchasePackage(pack)
    } catch (error) {
      if (isAlreadyBought(error)) {
        const restored = await restore()
        return restored === 'not restored' || restored === 'unreachable'
          ? 'unclear'
          : restored
      }
      const outcome = purchaseFailure(error)
      if (outcome === 'unclear' || outcome === 'failed')
        Sentry.captureException(error)
      return outcome
    }
    return 'bought'
  })

// Settles the next time the app is in front after having left it.
const backInFront = () => {
  const { promise, resolve } = Promise.withResolvers<void>()
  let left = false
  const listener = AppState.addEventListener('change', (state) => {
    if (state !== 'active') left = true
    else if (left) resolve()
  })
  return { back: promise, listener }
}

/**
 * Opens the App Store's page for the waitlist's code, and settles once the
 * Athlete is back. The App Store does not say what they did there, so it is
 * unclear until checkAgain looks; `onLeave` keeps that, in case iOS closes
 * the app meanwhile.
 */
export const redeem = (
  { redeemUrl }: WaitlistOffer,
  onLeave: () => void
): Promise<Bought> =>
  settled(async () => {
    const { back, listener } = backInFront()
    try {
      onLeave()
      await Linking.openURL(redeemUrl)
      await back
      return 'unclear'
    } finally {
      listener.remove()
    }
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
  })

/** What the running trial turns into, such as "€129.99 a year"; undefined while the store cannot say, and for an Athlete from the waitlist, whose first year may cost less. */
export const trialPrice = async (): Promise<string | undefined> => {
  if ((await identified()) !== undefined) return undefined
  if (joinedWaitlist === undefined) await askOffering()
  if (joinedWaitlist !== false) return undefined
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
