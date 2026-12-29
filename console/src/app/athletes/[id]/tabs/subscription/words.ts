import type {
  ConsoleAccess,
  ConsoleEntitlement,
  EntitlementDifference,
  RevenueCatNow,
  SubscriptionTab,
} from '@repo/contracts'

import { formatDay, formatTime } from '../../../../../audit/time'

/** Whether they can use TrainWise now, and what decides it. */
export const accessWords = ({
  active,
  from,
  endsAt,
}: ConsoleAccess): string => {
  if (from === 'synthetic')
    return 'Yes, as every Synthetic Athlete, without a subscription'
  if (from === 'none') return 'No, nothing TrainWise stored gives them access'
  if (from === 'free before launch' && endsAt !== null)
    return active
      ? `Yes, free from TrainWise until launch day, ${formatDay(endsAt)}`
      : `No, their free time from TrainWise ended on launch day, ${formatDay(endsAt)}`
  return active
    ? 'Yes, through the subscription stored below'
    : 'No, the subscription stored below ended'
}

const KIND_WORDS: Readonly<
  Record<NonNullable<ConsoleEntitlement['kind']>, string>
> = {
  trial: 'Free trial',
  paid: 'Paid',
  'grace period': 'Grace period, after a payment failed',
  granted: 'Granted in RevenueCat',
}

const STORE_WORDS: Readonly<
  Record<NonNullable<ConsoleEntitlement['store']>, string>
> = {
  'app store': 'App Store',
  'play store': 'Play Store',
  other: 'Another store',
}

const BILLING_WORDS = { monthly: 'Monthly', yearly: 'Yearly' }

const endWords = ({ active, endsAt, renews }: ConsoleEntitlement): string => {
  if (endsAt === null) return active ? 'No end' : 'None'
  const verb = active ? (renews ? 'Renews' : 'Ends') : 'Ended'
  return `${verb} ${formatTime(endsAt)}`
}

/** One line of the comparison, and which differences it shows. */
export interface Row {
  readonly label: string
  readonly shows: readonly EntitlementDifference[]
  readonly say: (entitlement: ConsoleEntitlement) => string
}

export const ROWS: readonly Row[] = [
  {
    label: 'Gives access',
    shows: ['access'],
    say: ({ active }) => (active ? 'Yes' : 'No'),
  },
  {
    label: 'State',
    shows: ['kind'],
    say: ({ active, kind, endsAt }) =>
      kind !== null && active
        ? KIND_WORDS[kind]
        : endsAt === null
          ? 'None'
          : 'Ended',
  },
  {
    label: 'Plan',
    shows: ['billing'],
    say: ({ billing, store }) => {
      if (billing !== null) return BILLING_WORDS[billing]
      return store === null ? 'None' : 'Not one TrainWise knows'
    },
  },
  {
    label: 'Store',
    shows: ['store'],
    say: ({ store }) => (store === null ? 'None' : STORE_WORDS[store]),
  },
  {
    label: 'Renews or ends (UTC)',
    shows: ['end', 'renewal'],
    say: endWords,
  },
]

const NO_SUBSCRIPTION: ConsoleEntitlement = {
  active: false,
  endsAt: null,
  kind: null,
  store: null,
  billing: null,
  renews: false,
}

export const orNone = (
  entitlement: ConsoleEntitlement | null
): ConsoleEntitlement => entitlement ?? NO_SUBSCRIPTION

/** Whether there is, or was, a subscription to show. */
export const hasSubscription = (
  entitlement: ConsoleEntitlement | null
): boolean =>
  entitlement !== null &&
  (entitlement.active ||
    entitlement.endsAt !== null ||
    entitlement.store !== null)

const DIFFERENCE_WORDS: Readonly<
  Record<Exclude<EntitlementDifference, 'access'>, string>
> = {
  end: 'when it ends',
  kind: 'its state',
  store: 'the store',
  billing: 'the plan',
  renewal: 'whether it renews',
}

const LIST = new Intl.ListFormat('en-GB')

const differing = (
  now: Extract<RevenueCatNow, { readonly outcome: 'read' }>
): string => {
  if (now.differences.includes('access'))
    return now.entitlement.active
      ? 'RevenueCat says their subscription gives access. What TrainWise stored does not.'
      : 'What TrainWise stored gives access. RevenueCat says they have no subscription that does.'
  const on = now.differences.flatMap((each) =>
    each === 'access' ? [] : [DIFFERENCE_WORDS[each]]
  )
  return `Both give access, but they disagree on ${LIST.format(on)}.`
}

/** What the two disagree on, and what to do about it, or null when nothing says they do. */
export const disagreement = (now: RevenueCatNow): string | null =>
  now.outcome === 'read' && now.differences.length > 0
    ? `${differing(now)} Press Fetch again above to store what RevenueCat says.`
    : null

const SILENCE_WORDS = {
  down: 'RevenueCat did not answer',
  slow: 'RevenueCat took too long to answer',
  busy: 'RevenueCat turned the request away for now',
}

/** Why there is nothing from RevenueCat to compare with, or null when there is. */
export const notCompared = (now: RevenueCatNow): string | null => {
  if (now.outcome === 'read') return null
  if (now.outcome === 'not asked')
    return 'RevenueCat was not asked, since a Synthetic Athlete has no subscription there.'
  if (now.outcome === 'customer not found')
    return 'RevenueCat does not know this Athlete, so there is nothing to compare with. What is stored stays as it is.'
  if (now.outcome === 'failed')
    return 'TrainWise could not read RevenueCat, so nothing was compared. The fault is in the logs.'
  const wait =
    now.retryAfterSeconds === undefined
      ? ''
      : ` in ${now.retryAfterSeconds} seconds`
  return `${SILENCE_WORDS[now.why]}, so nothing was compared. Open the Athlete again${wait} to try once more.`
}

/** That neither side shows a subscription, now or before. */
export const nothingStored = (now: RevenueCatNow): string => {
  if (now.outcome === 'read')
    return 'No subscription is stored, and RevenueCat lists none.'
  return now.outcome === 'customer not found'
    ? 'No subscription is stored, and RevenueCat does not know this Athlete.'
    : 'No subscription is stored.'
}

/** Why the stored subscription still gives access, though its end has passed. */
export const leewayWords = ({
  renews,
}: Pick<ConsoleEntitlement, 'renews'>): string =>
  renews
    ? 'The stored end has passed. Access goes on for an hour after it, while the store may still renew it.'
    : 'The stored end has passed, and it was not set to renew. Access stops an hour after that end.'

/** When TrainWise last asked RevenueCat and kept the answer. */
export const readWords = (stored: SubscriptionTab['stored']): string =>
  stored === null || stored.readAt === null
    ? 'Never'
    : formatTime(stored.readAt)
