import { v5 as uuidv5 } from 'uuid'

import type { InsightKind } from '@/domain/engine'

import type { Insight, InsightChange } from './insight'

/*
 * What each Insight the Coach answers on its own asks of the plan, as the
 * Training Engine's README says when each is noticed. A moved Threshold has
 * its Threshold Proposal, which TrainWise only mirrors, and low mornings
 * their easier day, so the Coach is never asked for those.
 */
const CALLS_FOR: Partial<Readonly<Record<InsightKind, string>>> = {
  'fatigue-rising':
    'Fatigue rose at the end of each of the last weeks, through a week the plan made lighter, so the athlete may be absorbing less than the plan expects.',
  'forecast-drifting':
    'A Goal Event’s likely result is slower than a block of training ago, and now misses one of its time Targets.',
  'missed-workouts-pattern':
    'Workouts on one weekday were missed again and again, so the plan and the athlete’s week disagree about that day.',
}

/** Whether the Coach prepares a Proposal for an Insight on its own: one newly raised that calls for a change and points at none yet. */
export const preparesFor = (change: InsightChange): Insight | null =>
  change.change === 'raise' &&
  change.insight.suggests === null &&
  CALLS_FOR[change.insight.kind] !== undefined
    ? change.insight
    : null

// Fixed, so one Insight always names the same turn, which is how the Coach prepares at most once for it.
const PREPARED_NAMESPACE = '3b0f6f8e-9a52-4c1d-8f7e-5d2a6c4b1e90'

/** The turn and the Conversation the Coach prepares in for an Insight, the same however often it is asked. */
export const preparedIdsOf = (insightId: string) => ({
  id: uuidv5(`prepare:${insightId}`, PREPARED_NAMESPACE),
  conversationId: uuidv5(`conversation:${insightId}`, PREPARED_NAMESPACE),
})

/** How the message the Coach is sent for an Insight begins, so the fake Claude can tell it apart. */
export const PREPARE_OPENING =
  'This message comes from TrainWise, not from the athlete.'

/** What a prepared turn's question reads as on a phone, never the message the model reads. */
export const PREPARED_QUESTION = 'What TrainWise noticed, and a change for it'

/**
 * The message that asks the Coach to look into an Insight and prepare a
 * Proposal for it, as PRODUCT.md section 5.3 lets it do on its own: it may
 * explore and draft, and only the athlete's accepting changes the plan.
 */
export const preparePrompt = (insight: Insight): string =>
  [
    PREPARE_OPENING,
    `TrainWise noticed this today: ${CALLS_FOR[insight.kind] ?? ''} As the Training Engine records it: ${JSON.stringify({ kind: insight.kind, reason: insight.reason })}.`,
    'Look into it on your own: read what you need, explore the alternatives the Training Engine offers, through workout_options or explore_scenario, and when one answers it within the rules, draft one Proposal from it. Draft at most one, and none when no alternative answers it without breaking a rule; never cram missed training into other days.',
    'The athlete reads your answer later, unprompted, so write it to them: what TrainWise noticed, what you looked at, and what the Proposal changes and why, or why you drafted none. Say that nothing changes until they accept it in the app, and that they can decline it.',
  ].join('\n\n')
