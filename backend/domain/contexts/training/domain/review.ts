import type { Comparison, InBand } from './comparison'
import { addDays } from './matching'
import {
  QUESTION_DAYS,
  type QuestionAnswer,
  type QuestionReason,
  reasonsToAsk,
} from './question'

/** Why a finished Workout stands out, so the Coach writes a Workout Review of it: an Activity Question's reasons, or one of these two. */
export type ReviewReason =
  | QuestionReason
  | 'clearly-ahead'
  | 'effort-far-from-plan'

/** How far apart, on the 1 to 10 scale, a rated effort and the one the Workout intends make a different session, such as an easy run rated 8. */
export const FAR_FROM_PLAN = 3

// Within this share of a band's width of its fast edge counts as at it, since an average rarely lands on the edge itself.
const AT_FAST_EDGE = 0.1

/** A Workout Review may be asked for until this many days after its Activity's day: its question's days and two more, so the run that finds the question expired still finds the Activity. */
export const REVIEW_DAYS = QUESTION_DAYS + 2

const atFastEnd = (target: InBand, pace: boolean): boolean => {
  const slack = (target.high - target.low) * AT_FAST_EDGE
  // Pace is seconds per kilometre, so its fast end is `low`.
  return pace
    ? target.done <= target.low + slack
    : target.done >= target.high - slack
}

/*
 * Every main step with a pace or power target done at or past the fast end
 * of its band, at a heart rate within its own, which can mean a Threshold
 * moved. A step with no heart rate to read cannot say so.
 */
const clearlyAhead = ({ steps }: Comparison): boolean => {
  const main = (steps ?? []).filter(
    (step) => step.kind === 'work' || step.kind === 'steady'
  )
  const targeted = main.filter(
    (step) => step.power !== null || step.pace !== null
  )
  return (
    targeted.length > 0 &&
    targeted.length === main.length &&
    targeted.every(
      (step) =>
        step.heartRate?.verdict === 'on-target' &&
        (step.power === null
          ? step.pace !== null && atFastEnd(step.pace, true)
          : atFastEnd(step.power, false))
    )
  )
}

/** Whether a rated effort is far from the one the Workout intends; never without both. */
export const effortFarFromPlan = (
  rated: number | null,
  intended: number | null
): boolean =>
  rated !== null &&
  intended !== null &&
  Math.abs(rated - intended) >= FAR_FROM_PLAN

/*
 * Why an Activity matched to its Workout stands out, if it does: the
 * reasons an Activity Question asks for, clearly ahead of its targets, or
 * an effort rated far from the one the Workout intends. Most stand out for
 * none, so an ordinary Workout gets no Workout Review and costs nothing.
 */
export const reasonsToReview = (
  comparison: Comparison,
  effort: { readonly rated: number | null; readonly intended: number | null }
): ReviewReason[] => [
  ...reasonsToAsk(comparison),
  ...(clearlyAhead(comparison) ? (['clearly-ahead'] as const) : []),
  ...(effortFarFromPlan(effort.rated, effort.intended)
    ? (['effort-far-from-plan'] as const)
    : []),
]

/** An Activity's question as reviewing reads it. */
export interface QuestionState {
  readonly expiresOn: string
  readonly withdrawn: boolean
  readonly answer: QuestionAnswer | null
}

/*
 * Whether the Workout Review of an Activity on `day` may be asked for on
 * `today`: while the Activity is recent, so an Import of old training asks
 * for none, and never while its question waits, so the Athlete's answer
 * shapes the review rather than the Coach guessing why.
 */
export const reviewDue = (
  day: string,
  today: string,
  /** Null when none was asked. */
  question: QuestionState | null
): boolean =>
  today <= addDays(day, REVIEW_DAYS) &&
  (question === null ||
    question.withdrawn ||
    question.answer !== null ||
    today > question.expiresOn)
