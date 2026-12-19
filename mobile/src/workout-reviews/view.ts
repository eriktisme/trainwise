import type { WorkoutCard } from '@repo/contracts'

import type { Comparison } from '@/activities/compare'
import type { PhoneMatch } from '@/db/schema'
import { formatCount, formatDay, formatDuration } from '@/format/format'
import { dayOf } from '@/plan/days'
import type { Sport } from '@/ui/sport'

/** A Coach turn TrainWise asked for about one Activity: its Workout Review, or the line added after a rating. */
export interface ReviewTurn {
  readonly id: string
  readonly activityId: string
  readonly conversationId: string
  readonly askedAt: Date
  readonly answer: string
  readonly outcome: string | null
  readonly proposalIds: readonly string[]
}

/** What the Athlete did with one Workout Review, as the phone holds it. */
export interface ReviewState {
  readonly readAt: Date | null
  readonly dismissedAt: Date | null
}

/** The Activity a Workout Review is of, as far as its numbers go. */
export interface ReviewedActivity {
  readonly id: string
  readonly name: string
  readonly sport: Sport
  readonly startedAt: Date
  readonly durationSeconds: number
  readonly trainingLoad: number | null
  readonly effort: number | null
  readonly match: PhoneMatch | null
}

/** One Workout Review the Coach wrote, in words. */
export interface WorkoutReviewView {
  readonly activityId: string
  readonly conversationId: string
  readonly writtenAt: Date
  /** The Workout it carried out, or the Activity's own name, with its day: "Tempo run · Tue 15 Dec". */
  readonly workout: string
  /** The Workout's name, or the Activity's own. */
  readonly title: string
  /** The review's first sentence. */
  readonly headline: string
  /** The rest of the review, empty when it was one sentence. */
  readonly rest: string
  /** What the Coach added once after a rating changed what the review says. */
  readonly added: string | undefined
  /** The numbers it rests on: time, load and how hard it felt, each against the plan where there is one. */
  readonly stats: readonly { readonly value: string; readonly label: string }[]
  /** The Activity against its Workout, as the Coach's Workout card draws it, in place of `stats` once compared. */
  readonly card: WorkoutCard | undefined
  readonly proposalIds: readonly string[]
  /** It waits for the Athlete until they read or dismiss it, on any phone. */
  readonly waiting: boolean
}

/** What the Activity says about its Workout Review: written, stopped by this month's limit, or none. */
export type ActivityReview =
  | { readonly kind: 'written'; readonly review: WorkoutReviewView }
  | { readonly kind: 'over cap' }

// The first sentence ends at a full stop, question or exclamation mark followed by a space, so "5.2 km" stays whole.
const FIRST_SENTENCE = /^(.+?[.!?])\s+(\S[\s\S]*)$/

/** A review split into its first sentence and the rest. */
export const splitHeadline = (
  answer: string
): { readonly headline: string; readonly rest: string } => {
  const text = answer.trim()
  const found = FIRST_SENTENCE.exec(text)
  return found === null
    ? { headline: text, rest: '' }
    : { headline: found[1] ?? text, rest: (found[2] ?? '').trim() }
}

const answered = (turn: ReviewTurn | undefined): turn is ReviewTurn =>
  turn !== undefined && turn.outcome === 'answered' && turn.answer.trim() !== ''

const comparisonOf = (match: PhoneMatch | null): Comparison | null =>
  match !== null && 'comparison' in match ? match.comparison : null

const cardOf = (activity: ReviewedActivity): WorkoutCard | undefined => {
  const { match } = activity
  if (match === null || !('comparison' in match) || match.comparison === null)
    return undefined
  return {
    kind: 'workout',
    activityId: activity.id,
    workoutId: match.workoutId,
    date: dayOf(activity.startedAt),
    sport: activity.sport,
    effort: activity.effort,
    comparison: match.comparison,
  }
}

const statsOf = (activity: ReviewedActivity): WorkoutReviewView['stats'] => {
  const comparison = comparisonOf(activity.match)
  return [
    comparison?.time == null
      ? undefined
      : {
          value: formatDuration(comparison.time.done),
          label: `of ${formatDuration(comparison.time.planned)} planned`,
        },
    comparison?.trainingLoad == null
      ? undefined
      : {
          value: formatCount(comparison.trainingLoad.done),
          label: `load, of ${formatCount(comparison.trainingLoad.planned)} planned`,
        },
    activity.effort === null
      ? undefined
      : { value: `${activity.effort} of 10`, label: 'how hard it felt' },
  ].filter((stat) => stat !== undefined)
}

/**
 * The Workout Review of each Activity on the phone, in the Activities'
 * order, which the phone reads newest first. The turns come oldest first,
 * as the Coach wrote them: the review, then at most one line added after a
 * rating. A review the Coach did not write, or whose Activity the phone no
 * longer holds, is left out.
 */
export const workoutReviewViews = ({
  turns,
  states,
  activities,
  workoutOf,
  today,
}: {
  readonly turns: readonly ReviewTurn[]
  readonly states: ReadonlyMap<string, ReviewState>
  readonly activities: readonly ReviewedActivity[]
  /** The title of the Workout an Activity carried out, when the plan on the phone holds it. */
  readonly workoutOf: (activity: ReviewedActivity) => string | undefined
  readonly today: Date
}): WorkoutReviewView[] =>
  activities.flatMap((activity) => {
    const shown = activityReview(activity, turns, states, workoutOf, today)
    return shown?.kind === 'written' ? [shown.review] : []
  })

/** What one Activity says about its Workout Review, from turns oldest first, or undefined when the Coach was not asked for one. */
export const activityReview = (
  activity: ReviewedActivity,
  turns: readonly ReviewTurn[],
  states: ReadonlyMap<string, ReviewState>,
  workoutOf: (activity: ReviewedActivity) => string | undefined,
  today: Date
): ActivityReview | undefined => {
  const [review, again] = turns.filter(
    ({ activityId }) => activityId === activity.id
  )
  if (review?.outcome === 'over cap') return { kind: 'over cap' }
  if (!answered(review)) return undefined
  const state = states.get(activity.id)
  return {
    kind: 'written',
    review: {
      activityId: activity.id,
      conversationId: review.conversationId,
      writtenAt: review.askedAt,
      // The day never breaks across lines, as "Tue 15" above "Dec".
      title: workoutOf(activity) ?? activity.name,
      workout: `${workoutOf(activity) ?? activity.name} · ${formatDay(activity.startedAt, today).replaceAll(' ', '\u00a0')}`,
      ...splitHeadline(review.answer),
      added: answered(again) ? again.answer.trim() : undefined,
      stats: statsOf(activity),
      card: cardOf(activity),
      proposalIds: review.proposalIds,
      waiting:
        (state?.readAt ?? null) === null &&
        (state?.dismissedAt ?? null) === null,
    },
  }
}
