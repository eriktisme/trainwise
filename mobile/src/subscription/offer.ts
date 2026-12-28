import { TRIAL_DAYS, trialDays } from './trial'

/** One way to pay, as the store prices it; every price is the store's own words, in the Athlete's currency. */
export interface PricedPlan {
  readonly id: 'yearly' | 'monthly'
  /** What is billed, such as "€129.99". */
  readonly price: string
  /** The yearly price by the month; undefined for one billed monthly. */
  readonly perMonth?: string
}

/** What the paywall sells, once the store has answered. */
export interface Offer {
  /** Yearly first. */
  readonly plans: readonly PricedPlan[]
  /** Whether the store starts this Athlete with free days. */
  readonly trial: boolean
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
  reminds: boolean
): TimelinePoint[] => {
  const { remindOn, endsOn } = trialDays(now)
  return [
    { when: 'Today', what: 'Everything in TrainWise, free' },
    ...(reminds
      ? [{ when: remindOn, what: 'A reminder that your trial is ending' }]
      : []),
    {
      when: endsOn,
      what: `${billed(plan)}, renewed until you cancel`,
    },
  ]
}

/** The words above the paywall's button. */
export const footerOf = (plan: PricedPlan, trial: boolean, now: Date) =>
  trial
    ? {
        terms: `${TRIAL_DAYS} days free, then ${billed(plan)}`,
        cancel: `Cancel by ${trialDays(now).cancelBy} and you pay nothing`,
        button: `Start ${TRIAL_DAYS} days free`,
      }
    : {
        terms: billed(plan),
        cancel: 'Renews until you cancel',
        button: 'Subscribe',
      }
