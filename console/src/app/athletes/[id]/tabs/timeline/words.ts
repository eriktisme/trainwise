import type { TimelineEvent, TimelineKind, TimelineWhat } from '@repo/contracts'

import { formatDate, formatDay } from '../../../../../audit/time'
import { ACTION_WORDS, REASON_WORDS } from '../../../../../audit/words'
import { dollars, failureWords, PROVIDER_NAMES } from '../../checks/words'

export type TimelineFilter = 'all' | TimelineKind

export const FILTER_WORDS: Readonly<Record<TimelineFilter, string>> = {
  all: 'All',
  plan: 'Season Plan',
  coach: 'Coach',
  activity: 'Activities',
  delivery: 'Delivery',
  'sign-in': 'Sign-ins',
  connection: 'Connections',
  subscription: 'Subscription',
  support: 'Support',
}

/** What an empty list says, since TrainWise keeps some kinds for 90 days only and nothing listed must not read as nothing happened. */
export const NONE_WORDS: Readonly<Record<TimelineFilter, string>> = {
  all: 'Nothing is on record for them.',
  plan: 'No Season Plan was ever drafted.',
  coach: 'They have no turn with the Coach.',
  activity: 'No Activity is stored for them.',
  delivery: 'No Delivery of the last 90 days is on record.',
  'sign-in':
    'No sign-in of the last 90 days is on record. The one at sign-up may be missing.',
  connection:
    'They have no Connection now, and none of the last 90 days is on record.',
  subscription: 'No change to a subscription in the last 90 days is on record.',
  support: 'Nobody has looked at them.',
}

/** One event as the Timeline shows it. */
export interface Said {
  readonly what: string
  readonly detail: string | null
  /** Something went wrong or waits, so it stands out. */
  readonly flag: 'wrong' | 'waits' | null
  /** Why it happened may be health data. */
  readonly gated: boolean
}

const SPORT_WORDS = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'Strength session',
  mobility: 'Mobility session',
}

const PLAN_WORDS = {
  'first plan': 'First Season Plan',
  draft: 'Draft of the Season Plan',
  proposal: 'Proposal',
}

const DELIVERY_WORDS = {
  sending: 'being sent',
  sent: 'sent',
  failed: 'not sent',
  stopped: 'being sent',
}

const SUBSCRIPTION_WORDS = {
  started: 'Subscription started',
  renewed: 'Subscription renewed',
  'plan changed': 'Subscription changed between monthly and yearly',
  'renewal off': 'Subscription set not to renew',
  'renewal on': 'Subscription set to renew again',
  ended: 'Subscription ended',
  'access ended': 'Access through RevenueCat ended',
}

const deliveryName = (goalEvent: boolean | null, date: string): string => {
  if (goalEvent === null) return `Delivery for ${formatDate(date)}`
  return `${goalEvent ? 'Goal Event' : 'Workout'} of ${formatDate(date)}`
}

const turnCost = (micros: number): string => {
  if (micros === 0) return 'no cost'
  return micros < 10_000 ? 'less than $0.01' : dollars(micros)
}

const plain = { detail: null, flag: null, gated: false }

export const said = (event: TimelineWhat | TimelineEvent): Said => {
  switch (event.kind) {
    case 'plan':
      return {
        ...plain,
        what: `${PLAN_WORDS[event.of]} ${event.became}`,
        // As on the Season Plan tab, where a first plan has no reason to hold back.
        gated: event.became === 'drafted' && event.of !== 'first plan',
      }
    case 'coach': {
      const { costMicros, heldMicros } = event
      return {
        ...plain,
        what: 'Coach turn',
        detail:
          heldMicros === 0
            ? turnCost(costMicros)
            : `at most ${turnCost(costMicros + heldMicros)}, not settled yet`,
      }
    }
    case 'activity':
      return {
        ...plain,
        // With its year, since an Import brings in Activities from long before.
        what: `${SPORT_WORDS[event.sport]} of ${formatDay(event.date)} arrived`,
        detail: event.unmatched ? 'Unmatched Activity' : null,
        flag: event.unmatched ? 'waits' : null,
      }
    case 'delivery': {
      const { provider, date, goalEvent, status, failure, wrong } = event
      return {
        ...plain,
        what: `${deliveryName(goalEvent, date)} ${DELIVERY_WORDS[status]} to ${PROVIDER_NAMES[provider]}`,
        detail:
          failure !== null
            ? failureWords(provider, failure)
            : status === 'stopped'
              ? 'Never finished'
              : null,
        flag: wrong ? 'wrong' : null,
      }
    }
    case 'sign-in':
      return { ...plain, what: 'Signed in' }
    case 'connection':
      return {
        ...plain,
        what:
          event.became !== 'lost'
            ? `${PROVIDER_NAMES[event.provider]} ${event.became === 'made' ? 'connected' : 'disconnected by them'}`
            : `Connection to ${PROVIDER_NAMES[event.provider]}`,
        detail: event.became === 'lost' ? 'Lost' : null,
        flag: event.became === 'lost' ? 'wrong' : null,
      }
    case 'subscription':
      return {
        ...plain,
        what: SUBSCRIPTION_WORDS[event.became],
        detail: event.learned ? 'When TrainWise learned of it' : null,
      }
  }
  const { action, operator, reason, ticketNumber } = event
  const ticket = ticketNumber === null ? '' : `, ticket ${ticketNumber}`
  return {
    ...plain,
    what: ACTION_WORDS[action],
    detail: `${operator}, ${REASON_WORDS[reason]}${ticket}`,
  }
}

/** The events under the day each happened on, in the order they come. */
export const byDay = (
  events: readonly TimelineEvent[]
): ReadonlyMap<string, readonly TimelineEvent[]> => {
  const days = new Map<string, TimelineEvent[]>()
  for (const event of events)
    days.set(event.day, [...(days.get(event.day) ?? []), event])
  return days
}
