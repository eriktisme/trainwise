import type { AccessEnded } from '@repo/contracts'

import { formatDayOfYear } from '@/format/format'

import { endedOf, endPassed, type EntitlementRow } from './entitlement'
import { cancelBy, mayBeCharged } from './trial'

type Store = NonNullable<EntitlementRow['store']>

/** The store's name in a sentence. */
export const STORE_NAMES: Readonly<Record<Store, string>> = {
  'app store': 'the App Store',
  'play store': 'Google Play',
  other: 'the store you bought it in',
}

/** The subscription in words, for its row in the account menu and its own screen. */
export interface SubscriptionSummary {
  /** The second line of the row. */
  readonly row: string
  /** The plan and the date that matters. */
  readonly headline: string
  /** What the headline means; left out when `caution` says it. */
  readonly explanation?: string
  /** A payment that did not go through, which only the Athlete can settle. */
  readonly caution?: string
  /** The one next step, if there is one. */
  readonly step?:
    | 'update payment'
    | 'subscribe'
    | 'subscribe again'
    | 'try free'
  /** What can be done in the store. */
  readonly inStore?: 'manage' | 'manage or refund'
  /** Whether to offer Restore purchases, once nothing is running. */
  readonly restores?: boolean
}

const PLANS = { monthly: 'Monthly', yearly: 'Yearly' } as const

// On one line, so large text never parts a day from its month.
const dayOf = (at: Date, now: Date): string =>
  formatDayOfYear(at, now).replaceAll(' ', '\u00a0')

const startOfDay = (at: Date): Date =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate())

const STAYS = 'Your training stays here, and you can still read all of it.'

const STILL_READABLE = 'You can still read all your training after that day.'

const never: SubscriptionSummary = {
  row: '14 days free with your first season plan',
  headline: 'Not started yet',
  explanation:
    'Your 14 free days start when you accept your first season plan.',
  restores: true,
}

const endedOn = (
  day: string | undefined,
  store: string
): SubscriptionSummary => {
  const words = day === undefined ? 'Ended' : `Ended on ${day}`
  return {
    row: words,
    headline: words,
    explanation: `${STAYS} If a payment failed, you settle it in ${store}.`,
    step: 'subscribe again',
    inStore: 'manage',
    restores: true,
  }
}

const freeTimeEndedOn = (
  day: string | undefined,
  hadTrial: boolean
): SubscriptionSummary => {
  const words = 'Your free time has ended'
  return {
    row: words,
    headline: day === undefined ? words : `Your free time ended on ${day}`,
    explanation: STAYS,
    step: hadTrial ? 'subscribe' : 'try free',
    restores: true,
  }
}

const grantedUntil = (day: string | undefined): SubscriptionSummary => {
  const words = day === undefined ? 'Free' : `Free until ${day}`
  return {
    row: words,
    headline: words,
    explanation:
      'TrainWise gave you this time. Nothing renews and nothing is billed.',
  }
}

/** What ended, by the same rule as the rest of the app; a row that is not active and has no end was a subscription too, unless none ever began. */
const whatEnded = (held: EntitlementRow, now: Date): AccessEnded | undefined =>
  endedOf(held, now) ??
  (!held.active && held.hadTrial ? 'subscription ended' : undefined)

/** Whether its end came and went with no word of a renewal or a payment since. */
const isOverdue = (held: EntitlementRow, now: Date): boolean =>
  held.endsAt !== null &&
  (held.renews ? held.endsAt <= now : endPassed(held, now))

/** What the phone last heard of the subscription, or undefined before TrainWise has said. */
export const summaryOf = (
  held: EntitlementRow | undefined,
  now: Date
): SubscriptionSummary | undefined => {
  if (held === undefined) return undefined
  const { active, endsAt, kind, billing, renews, hadTrial } = held
  const day = endsAt === null ? undefined : dayOf(endsAt, now)
  const store = STORE_NAMES[held.store ?? 'other']
  const ended = whatEnded(held, now)
  if (ended === 'free time ended') return freeTimeEndedOn(day, hadTrial)
  if (ended !== undefined) return endedOn(day, store)
  if (!active) return never
  if (kind === 'granted') return grantedUntil(day)

  const inWords = (words: string, row = words) => ({
    row,
    headline:
      billing === null
        ? words
        : `${PLANS[billing]}, ${words.charAt(0).toLowerCase()}${words.slice(1)}`,
  })
  if (endsAt === null)
    return {
      ...inWords('Open'),
      explanation: `You manage it in ${store}.`,
      inStore: 'manage',
    }
  if (isOverdue(held, now))
    return {
      ...inWords(
        kind === 'grace period'
          ? `Was open until ${day}`
          : `Was due to renew on ${day}`
      ),
      explanation: `TrainWise has not heard yet whether ${kind === 'grace period' ? 'your payment went through' : 'it did'}. The new date shows here once it has.`,
      inStore: 'manage',
    }
  if (kind === 'grace period')
    return {
      ...inWords(`Open until ${day}`),
      row: 'Your payment did not go through',
      caution: `Update how you pay in ${store} by ${day}, or your subscription ends then.`,
      step: 'update payment',
    }

  const stopBy =
    cancelBy(endsAt) < startOfDay(now)
      ? undefined
      : `Cancel by ${dayOf(cancelBy(endsAt), now)}`
  if (kind === 'trial')
    return {
      ...inWords(`Free until ${day}`),
      explanation: renews
        ? [
            'After that you pay for it, and it renews by itself.',
            ...(stopBy === undefined ? [] : [`${stopBy} and you pay nothing.`]),
            ...(mayBeCharged(endsAt, now)
              ? ['The first payment may already have been taken.']
              : []),
          ].join(' ')
        : `It does not renew, so you pay nothing. ${STILL_READABLE}`,
      inStore: 'manage',
    }
  return {
    // Never what renews: a switch to the other plan can be waiting for that day.
    ...(renews
      ? inWords(`Next payment on ${day}`, `Renews on ${day}`)
      : inWords(`Open until ${day}`)),
    explanation: renews
      ? [
          'It renews by itself.',
          ...(stopBy === undefined
            ? []
            : [`${stopBy} and you pay nothing more.`]),
        ].join(' ')
      : `It does not renew, so you pay nothing more. ${STILL_READABLE}`,
    // Only the two stores have a page to ask on that TrainWise can name.
    inStore: held.store === 'other' ? 'manage' : 'manage or refund',
  }
}

/** What someone leaving TrainWise needs to know of a subscription the store bills or can still bill, or undefined when there is none. */
export const stillBilled = (
  held: EntitlementRow | undefined,
  now: Date
): { readonly store: string; readonly message: string } | undefined => {
  if (held === undefined || held.store === null) return undefined
  const { kind, endsAt } = held
  const store = STORE_NAMES[held.store]
  if (whatEnded(held, now) !== undefined)
    return {
      store,
      message: `If you did not cancel it in ${store}, it can still bill you.`,
    }
  // The store keeps trying a payment that failed, whether or not it says the subscription renews.
  if (!held.renews && kind !== 'grace period') return undefined
  if (kind !== 'trial' || endsAt === null || isOverdue(held, now))
    return {
      store,
      message: `You keep paying for it until you cancel it in ${store}.`,
    }
  return {
    store,
    message: mayBeCharged(endsAt, now)
      ? `The first payment may already have been taken. You keep paying for it until you cancel it in ${store}.`
      : `You start paying for it on ${dayOf(endsAt, now)}, unless you cancel it in ${store}.`,
  }
}
