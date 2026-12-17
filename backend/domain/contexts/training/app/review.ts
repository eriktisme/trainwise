import type { Match } from '../domain/match'
import {
  effortFarFromPlan,
  type ReviewReason,
  reasonsToReview,
  reviewDue,
} from '../domain/review'
import type { WorkoutsPlanned } from '../domain/workout'
import type {
  AthletesMatches,
  AthletesQuestions,
  StoredActivityToMatch,
  WorkoutReviews,
} from './ports'

export interface ReviewPorts {
  readonly matches: Pick<AthletesMatches, 'activity'>
  readonly questions: Pick<AthletesQuestions, 'find'>
  readonly workoutsPlanned: WorkoutsPlanned
  readonly reviews: WorkoutReviews
  /** The Athlete's today, as YYYY-MM-DD. */
  readonly today: () => string
  /** False once the Athlete turned off looking at their Activities in their Coach Settings. */
  readonly asks: () => Promise<boolean>
}

type Matched = Extract<Match, { workoutId: string }>

/** How hard the Workout an Activity carried out is meant to feel, or null when the plan no longer has it. */
export const intendedEffortOf = async (
  workoutsPlanned: WorkoutsPlanned,
  { workoutId, workoutDate }: Matched
): Promise<number | null> =>
  (await workoutsPlanned(workoutDate, workoutDate))
    .flatMap((day) => day.workouts)
    .find((workout) => workout.id === workoutId)?.effort ?? null

/** Why an Activity stands out now, with its day, or null when it was matched to no Workout without asking. */
export const whyItStandsOut = async (
  ports: Pick<ReviewPorts, 'matches' | 'workoutsPlanned'>,
  activityId: string
): Promise<{
  readonly day: string
  readonly reasons: readonly ReviewReason[]
} | null> => {
  const activity = await ports.matches.activity(activityId)
  const match = activity?.match
  if (activity === null || match?.status !== 'matched') return null
  return {
    day: activity.day,
    reasons: reasonsToReview(match.comparison, {
      rated: activity.effort,
      intended: await intendedEffortOf(ports.workoutsPlanned, match),
    }),
  }
}

/** Asks for the Workout Review of an Activity once the Athlete answered its question, if it stands out. */
export const reviewAnswered = async (
  ports: ReviewPorts,
  activityId: string
): Promise<void> => {
  const standing = await whyItStandsOut(ports, activityId)
  if (
    standing !== null &&
    standing.reasons.length > 0 &&
    (await ports.asks()) &&
    reviewDue(
      standing.day,
      ports.today(),
      await ports.questions.find(activityId)
    )
  )
    await ports.reviews.ask(activityId)
}

/*
 * After the Athlete rated an Activity, from `before`, as it was: when the
 * rating moved it across far from what its Workout intends, either way,
 * it changes what a Workout Review says, so the Coach adds to the review
 * once, or writes the first when only the rating makes it stand out. A
 * rating that changes nothing of that asks for nothing.
 */
export const reviewRated = async (
  ports: ReviewPorts,
  before: StoredActivityToMatch,
  rated: number | null
): Promise<void> => {
  const match = before.match
  if (match?.status !== 'matched') return
  const intended = await intendedEffortOf(ports.workoutsPlanned, match)
  if (
    effortFarFromPlan(before.effort, intended) ===
      effortFarFromPlan(rated, intended) ||
    !(await ports.asks()) ||
    !reviewDue(before.day, ports.today(), await ports.questions.find(before.id))
  )
    return
  const stoodOut =
    reasonsToReview(match.comparison, { rated: before.effort, intended })
      .length > 0
  await (stoodOut
    ? ports.reviews.askAgain(before.id)
    : ports.reviews.ask(before.id))
}
