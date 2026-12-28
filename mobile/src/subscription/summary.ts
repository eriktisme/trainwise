import { formatDayOfYear } from '@/format/format'

import type { EntitlementRow } from './entitlement'
import { cancelBy } from './trial'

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
  readonly step?:
    | 'manage'
    | 'manage or refund'
    | 'update payment'
    | 'subscribe'
    | 'try free'
  /** Whether to offer Restore purchases, once nothing is running. */
  readonly restores?: boolean
}

const PLANS = { monthly: 'Monthly', yearly: 'Yearly' } as const

// On one line, so large text never parts a day from its month.
const dayOf = (at: Date, today: Date): string =>
  formatDayOfYear(at, today).replaceAll(' ', '\u00a0')

const STAYS = 'Your training stays here, and you can still read all of it.'

const STILL_READABLE = 'You can still read all your training after that day.'

const never: SubscriptionSummary = {
  row: '14 days free with your first season plan',
  headline: 'Not started yet',
  explanation:
    'Your 14 free days start when you accept your first season plan.',
  restores: true,
}

const endedOn = (day: string | undefined): SubscriptionSummary => {
  const words = day === undefined ? 'Ended' : `Ended on ${day}`
  return {
    row: words,
    headline: words,
    explanation: STAYS,
    step: 'subscribe',
    restores: true,
  }
}

const freeTimeEndedOn = (day: string | undefined): SubscriptionSummary => {
  const words = 'Your free time has ended'
  return {
    row: words,
    headline: day === undefined ? words : `Your free time ended on ${day}`,
    explanation: STAYS,
    step: 'try free',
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

/** Whether what ended is time TrainWise gave, rather than a subscription, which always has a store. */
const wasFreeTime = ({ store }: EntitlementRow): boolean => store === null

/** What the phone last heard of the subscription, or undefined before TrainWise has said; `today` is midnight at its start. */
export const summaryOf = (
  held: EntitlementRow | undefined,
  today: Date
): SubscriptionSummary | undefined => {
  if (held === undefined) return undefined
  const { active, endsAt, kind, billing, renews, hadTrial } = held
  const day = endsAt === null ? undefined : dayOf(endsAt, today)
  const ended = wasFreeTime(held) ? freeTimeEndedOn(day) : endedOn(day)
  if (!active) return endsAt === null && !hadTrial ? never : ended
  const isPast = endsAt !== null && endsAt < today
  // One that renews has most likely done so, which the phone hears with its next Update.
  if (isPast && (!renews || kind === 'grace period')) return ended
  if (kind === 'granted') return grantedUntil(day)

  const store = STORE_NAMES[held.store ?? 'other']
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
      step: 'manage',
    }
  if (kind === 'grace period')
    return {
      ...inWords(`Open until ${day}`),
      row: 'Your payment did not go through',
      caution: `Update how you pay in ${store} by ${day}, or your subscription ends then.`,
      step: 'update payment',
    }
  if (isPast)
    return {
      ...inWords(`Was due to renew on ${day}`),
      explanation:
        'TrainWise has not heard yet whether it did. The new date shows here once it has.',
      step: 'manage',
    }

  const stopBy =
    cancelBy(endsAt) < today
      ? undefined
      : `Cancel by ${dayOf(cancelBy(endsAt), today)}`
  if (kind === 'trial')
    return {
      ...inWords(`Free until ${day}`),
      explanation: renews
        ? [
            'After that you pay for it, and it renews by itself.',
            ...(stopBy === undefined ? [] : [`${stopBy} and you pay nothing.`]),
          ].join(' ')
        : `You cancelled it, so you pay nothing. ${STILL_READABLE}`,
      step: 'manage',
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
      : `You cancelled it, so you pay nothing more. ${STILL_READABLE}`,
    // Only the two stores have a page to ask on that TrainWise can name.
    step: held.store === 'other' ? 'manage' : 'manage or refund',
  }
}

/** What someone leaving TrainWise needs to know of a subscription still being billed, or undefined when none is. */
export const stillBilled = (
  held: EntitlementRow | undefined,
  today: Date
): { readonly store: string; readonly message: string } | undefined => {
  // The store keeps trying a payment that failed, whether or not it says the subscription renews.
  if (
    held === undefined ||
    !held.active ||
    !(held.renews || held.kind === 'grace period')
  )
    return undefined
  const store = STORE_NAMES[held.store ?? 'other']
  return {
    store,
    message:
      held.kind === 'trial' && held.endsAt !== null && held.endsAt >= today
        ? `You start paying for it on ${dayOf(held.endsAt, today)}, unless you cancel it in ${store}.`
        : `You keep paying for it until you cancel it in ${store}.`,
  }
}
