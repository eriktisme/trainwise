import { v5 as uuidv5 } from 'uuid'

import type { ReviewReason } from '@/domain/contexts/training'

// What each reason a finished Workout stands out for means, as training's reasonsToReview decides it.
const STOOD_OUT: Readonly<Record<ReviewReason, string>> = {
  'cut-short': 'it was cut short, under four fifths of its planned time',
  stopped: 'it stopped before every planned repeat was done',
  'off-target':
    'at least half its main steps were well under their pace or power',
  'hard-heart-rate':
    'at least half its main steps had a heart rate well above their band while the pace or power was not above its own',
  'clearly-ahead':
    'every main step was at or past the fast end of its pace or power band at a heart rate within its band',
  'effort-far-from-plan':
    'the athlete rated its effort 3 points or more from what the Workout intends, on the 1 to 10 scale',
}

// Fixed, so one Activity always names the same turns, which is how the Coach writes one Workout Review of it and adds to it once.
const REVIEW_NAMESPACE = '88b20110-8a76-43f0-8090-569b76b52163'

/** The Conversation of an Activity's Workout Review, its turn, and the one turn that may add to it after a rating. */
export const workoutReviewIdsOf = (activityId: string) => ({
  conversationId: uuidv5(`conversation:${activityId}`, REVIEW_NAMESPACE),
  id: uuidv5(`review:${activityId}`, REVIEW_NAMESPACE),
  againId: uuidv5(`review-again:${activityId}`, REVIEW_NAMESPACE),
})

/** How the message asking for a Workout Review begins, so the fake Claude can tell it apart. */
export const REVIEW_OPENING =
  'TrainWise sends this, not the athlete: a finished Workout stood out.'

/** How the message asking the Coach to add to it after a rating begins. */
export const REVIEW_AGAIN_OPENING =
  'TrainWise sends this, not the athlete: the athlete rated how hard that Workout felt.'

/** The sentence that lets a Workout Review draft a Proposal, only while preparing Proposals is on. */
export const REVIEW_MAY_PROPOSE =
  'When it calls for a change in the coming days, explore the Workout Options of the Workout it touches and draft at most one Proposal, from an option that breaks no rule; draft none when nothing calls for a change, which is most of the time.'

/** What a Workout Review's turns read as on a phone, never the message the model read. */
export const REVIEW_QUESTION = 'What stood out in this Workout'
export const REVIEW_AGAIN_QUESTION = 'What how hard it felt changes'

const GROUNDED =
  'Quote only numbers your tools returned, exactly as they display them. Give no cause the athlete did not give: when they answered why, read the session by their answer, and when they did not, say what the numbers show without guessing why.'

/**
 * The message that asks the Coach for a Workout Review of one Activity that
 * stood out: two or three sentences on what happened, what it likely means
 * and what to keep in mind, from what its tools read, and at most one
 * Proposal, as PRODUCT.md section 5.3 lets it prepare on its own.
 */
export const workoutReviewPrompt = (review: {
  readonly activityId: string
  readonly day: string
  readonly reasons: readonly ReviewReason[]
  readonly mayPropose: boolean
}): string =>
  [
    REVIEW_OPENING,
    `The Activity of ${review.day} carried out its Workout, and stood out because ${review.reasons.map((reason) => STOOD_OUT[reason]).join(', and ')}. As TrainWise records it: ${JSON.stringify({ activityId: review.activityId, reasons: review.reasons })}.`,
    'Read it first with the activities tool for that day: how it compared with its Workout step by step, how hard the athlete said it felt, and their answer to the question about it, if any. Read its Week or Workout too when the plan around it matters.',
    `Then write the athlete a Workout Review of two or three sentences: what happened, what it likely means, and what to keep in mind for the next days. ${GROUNDED} If they said it hurt, that has reached the pain rule already, so draft no Pain Report.`,
    review.mayPropose
      ? `${REVIEW_MAY_PROPOSE} Say that a Proposal you drafted waits for them to accept or decline in the app, and that nothing changes until they do; with one drafted, never also tell them to keep the next days as planned.`
      : 'Draft no Proposal: the athlete turned preparing Proposals off.',
  ].join('\n\n')

/** The message that asks the Coach to add to its Workout Review once, after a rating changed what it says. */
export const reviewAgainPrompt = (day: string): string =>
  [
    REVIEW_AGAIN_OPENING,
    `The athlete has since rated how hard the Activity of ${day} felt, which changes what your Workout Review said. Read it again with the activities tool for that day, then add in one or two sentences what the rating changes, without repeating the review. ${GROUNDED} Draft nothing.`,
  ].join('\n\n')
