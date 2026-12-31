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
import { readInsightInputs } from '@/insights/rows'
import { type InsightView, insightViews, ridingOn } from '@/insights/view'
import type { PhoneDatabase } from '@/update/update'
import type { WorkoutReviewView } from '@/workout-reviews/view'

import { heldUntil, notifies, readCoachSettings } from './coach-settings'
import { type Notice, type Notifier, tell } from './notice'
import { reviewsByProposal } from './workout-reviews'

const ANSWER = 'Open it to accept or decline.'

const OPTION_CODES = new Set(['moved', 'swapped', 'shortened', 'eased'])
const PAIN_CODES = new Set([
  'pain-eased',
  'pain-lengthened',
  'see-a-professional',
])

// By what it answers, in the order the Athlete would most want to know it; an Insight it answers says why in its own words.
const planNotice = (row: ProposalRow, noticed?: InsightView): Notice => {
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
    body:
      noticed === undefined ? `${why}${ANSWER}` : `${noticed.title}. ${ANSWER}`,
    url: `/proposal/${row.id}`,
  }
}

const thresholdNotice = (
  row: ThresholdProposalRow,
  now: Date,
  noticed?: InsightView
): Notice | undefined => {
  const view = thresholdProposalView(row, [], now)
  // A measure this build cannot show has no card either.
  if (view === undefined) return undefined
  const change =
    view.was === undefined ? view.now : `from ${view.was} to ${view.now}`
  return {
    id: row.id,
    title: view.title,
    body:
      noticed === undefined
        ? `${view.forWhom}, ${change}. ${ANSWER}`
        : `${noticed.title}, ${change}. ${ANSWER}`,
    url: `/threshold-proposal/${row.id}`,
  }
}

// The Coach's Workout Review that drafted it speaks for both, and opens the review, where the change is one tap on.
const reviewNotice = (row: ProposalRow, review: WorkoutReviewView): Notice => ({
  id: row.id,
  title: `Workout Review · ${review.workout}`,
  body: `${review.headline} The Coach drafted a change. ${ANSWER}`,
  url: `/workout-review/${review.activityId}`,
})

const waitingNotices = (db: PhoneDatabase, now: Date): Notice[] => {
  const riding = ridingOn(insightViews(readInsightInputs(db), now, false))
  const reviews = reviewsByProposal(db, now)
  return [
    ...readWaitingProposals(db).map((row) => {
      const review = reviews.get(row.id)
      return review === undefined
        ? planNotice(row, riding.get(row.id))
        : reviewNotice(row, review)
    }),
    ...readThresholdProposals(db)
      .filter(({ answer }) => answer === null)
      .flatMap((row) => thresholdNotice(row, now, riding.get(row.id)) ?? []),
  ]
}

/** Tells the Athlete of each Proposal of either kind that arrived with an Update, once, as `tell` describes and their Coach Settings allow; one an Insight suggests says so in the Insight's words, and one a Workout Review drafted in the review's. */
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
