import type { OfferingAnswer } from '@repo/contracts'

import { TRIAL_DAYS, trialDays } from './trial'

/** One way to pay, as the store prices it; every price is the store's own words, in the Athlete's currency. */
export interface PricedPlan {
  readonly id: 'yearly' | 'monthly'
  /** What is billed, such as "€129.99". */
  readonly price: string
  /** The yearly price by the month; undefined for one billed monthly. */
  readonly perMonth?: string
}

/** The first year for an Athlete from the waitlist, bought with a code in the App Store itself. */
export interface WaitlistOffer {
  /** What the first year costs, such as "€99.99". */
  readonly firstYear: string
  /** The App Store's page for the code, already filled in. */
  readonly redeemUrl: string
}

/** What the paywall sells, once the store has answered. */
export interface Offer {
  /** Yearly first. */
  readonly plans: readonly PricedPlan[]
  /** Whether the store starts this Athlete with free days. */
  readonly trial: boolean
  /** Sold instead of a choice of plans. */
  readonly waitlist?: WaitlistOffer
  /** They joined the waitlist, but subscribed or had a trial before. */
  readonly missedWaitlistOffer?: boolean
}

/** Where to redeem the waitlist's code, or undefined for an Athlete who pays the normal prices, as everyone does until there is a code. Throws without the App Store ID, since the normal prices would then cost them more. */
export const redeemUrlOf = (
  { offering, offerCode }: OfferingAnswer,
  appStoreId: string | undefined
): string | undefined => {
  if (offering !== 'waitlist' || !offerCode) return undefined
  if (!appStoreId) throw new Error('This build has no App Store ID.')
  return `https://apps.apple.com/redeem?ctx=offercodes&id=${appStoreId}&code=${encodeURIComponent(offerCode)}`
}

/** The amount billed and how often, such as "€129.99 a year". */
export const billed = ({ id, price }: PricedPlan): string =>
  `${price} a ${id === 'yearly' ? 'year' : 'month'}`

/** A plan as one of the paywall's choices, the amount billed first, as Apple requires. */
export const planChoice = (plan: PricedPlan) => ({
  value: plan.id,
  title: `${plan.id === 'yearly' ? 'Yearly' : 'Monthly'}, ${billed(plan)}`,
  detail:
    plan.perMonth === undefined
      ? undefined
      : `That is ${plan.perMonth} a month`,
  testID: `plan-${plan.id}`,
})

export interface TimelinePoint {
  readonly when: string
  readonly what: string
}

/** What happens when, for a trial started now; the reminder only for an Athlete it can reach. */
export const timelineOf = (
  plan: PricedPlan,
  now: Date,
  reminds: boolean,
  firstYear?: string
): TimelinePoint[] => {
  const { remindOn, endsOn, yearLaterOn } = trialDays(now)
  return [
    { when: 'Today', what: 'Everything in TrainWise, free' },
    ...(reminds
      ? [{ when: remindOn, what: 'A reminder that your trial is ending' }]
      : []),
    ...(firstYear === undefined
      ? []
      : [{ when: endsOn, what: `${firstYear} for your first year` }]),
    {
      when: firstYear === undefined ? endsOn : yearLaterOn,
      what: `${billed(plan)}, renewed until you cancel`,
    },
  ]
}

/** The words above the paywall's button. */
export const footerOf = (
  plan: PricedPlan,
  trial: boolean,
  now: Date,
  firstYear?: string
) =>
  trial
    ? {
        terms: `${TRIAL_DAYS} days free, then ${firstYear === undefined ? billed(plan) : `${firstYear} for the first year`}`,
        cancel: `Cancel by ${trialDays(now).cancelBy} and you pay nothing`,
        button:
          firstYear === undefined
            ? `Start ${TRIAL_DAYS} days free`
            : 'Continue in the App Store',
      }
    : {
        terms: billed(plan),
        cancel: 'Renews until you cancel',
        button: 'Subscribe',
      }
