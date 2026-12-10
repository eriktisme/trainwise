import {
  type ProposalRow,
  readProposals,
  readWaitingProposals,
} from '@/plan/proposals'
import { thresholdProposalView } from '@/thresholds/proposal-view'
import {
  readThresholdProposals,
  type ThresholdProposalRow,
} from '@/thresholds/proposals'
import type { PhoneDatabase } from '@/update/update'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notice, type Notifier, tell } from './notice'

const ANSWER = 'Open it to approve or decline.'

const OPTION_CODES = new Set(['moved', 'swapped', 'shortened', 'eased'])
const PAIN_CODES = new Set([
  'pain-eased',
  'pain-lengthened',
  'see-a-professional',
])

// By what it answers, in the order the Athlete would most want to know it.
const planNotice = (row: ProposalRow): Notice => {
  const codes = row.reasons.map(({ code }) => code)
  const why = codes.some((code) => PAIN_CODES.has(code))
    ? 'For the pain you reported. '
    : codes.includes('readiness')
      ? "An easier day, for today's Readiness. "
      : codes.includes('missed-workout')
        ? 'For a missed workout. '
        : codes.some((code) => OPTION_CODES.has(code))
          ? 'For the change you chose. '
          : ''
  return {
    id: row.id,
    title: 'A change to your plan',
    body: `${why}${ANSWER}`,
    url: `/proposal/${row.id}`,
  }
}

const thresholdNotice = (
  row: ThresholdProposalRow,
  now: Date
): Notice | undefined => {
  const view = thresholdProposalView(row, [], now)
  // A measure this build cannot show has no card either.
  if (view === undefined) return undefined
  return {
    id: row.id,
    title: view.title,
    body: `${view.forWhom}, from ${view.was} to ${view.now}. ${ANSWER}`,
    url: `/threshold-proposal/${row.id}`,
  }
}

const waitingNotices = (db: PhoneDatabase, now: Date): Notice[] => [
  ...readWaitingProposals(db).map(planNotice),
  ...readThresholdProposals(db)
    .filter(({ answer }) => answer === null)
    .flatMap((row) => thresholdNotice(row, now) ?? []),
]

/** Tells the Athlete of each Proposal of either kind that arrived with an Update, once, as `tell` describes and their Coach Settings allow. */
export const tellOfProposals = (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> => {
  const settings = readCoachSettings(db)
  return tell(
    db,
    notifier,
    'proposal',
    waitingNotices(db, now),
    [
      ...readProposals(db).map(({ id }) => id),
      ...readThresholdProposals(db).map(({ id }) => id),
    ],
    {
      notify: notifies(settings).proposal,
      heldUntil: heldUntil(settings, now),
    }
  )
}
