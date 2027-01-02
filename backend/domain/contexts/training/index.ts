import { coachSettingsOf, timeZoneOf } from '@/domain/contexts/athletes'
import type { AthleteScope } from '@/domain/db/connection'
import { type Copier, copied } from '@/domain/db/copier'
import { eraserOf } from '@/domain/db/eraser'
import {
  activities as activitiesTable,
  activityMatches,
  activityQuestions,
  missedWorkouts,
  perceivedEfforts,
  removedActivities,
  updateCounters,
} from './adapters/tables'

import * as answering from './app/answer-question'
import type { QuestionAnswered } from './app/answer-question'
import * as explaining from './app/explain-activity'
import type { Explanation } from './app/explain-activity'
import * as matching from './app/match-activities'
import type { Matched } from './app/match-activities'
import * as hiding from './app/hide-bests'
import type { Hiding } from './app/hide-bests'
import * as rating from './app/rate-effort'
import type { Rating } from './app/rate-effort'
import { type ReviewPorts, whyItStandsOut } from './app/review'
import type {
  ActivitySource,
  ActivityToMeasure,
  MeasuredActivity,
  NewActivity,
  ProviderActivity,
} from './domain/activity'
import type { MatchAnswer } from './domain/match'
import { dayWhere } from './domain/matching'
import type { ReviewReason } from './domain/review'
import type { WorkoutsPlanned } from './domain/workout'
import { postgresAthletesActivities } from './adapters/postgres'
import { postgresAthletesMatches } from './adapters/matches-postgres'
import { postgresAthletesEfforts } from './adapters/efforts-postgres'
import { postgresHiddenBests } from './adapters/bests-postgres'
import { postgresAthletesQuestions } from './adapters/questions-postgres'
import { outboxWorkoutReviews } from './adapters/reviews-outbox'

export type {
  Activity,
  ActivityBests,
  ActivityExercise,
  ActivityInterval,
  ActivitySet,
  ActivitySetKind,
  ActivityMeasures,
  ActivitySource,
  ActivityToMeasure,
  BestEffort,
  HeartRatePace,
  MeasuredActivity,
  NewActivity,
  PowerCurvePoint,
  ProviderActivity,
  Sport,
  TimeInZones,
  ZoneMeasure,
} from './domain/activity'
export {
  BEST_EFFORT_METERS,
  POWER_CURVE_SECONDS,
  SPORTS,
} from './domain/activity'
export type {
  Amount,
  Comparison,
  InBand,
  StepComparison,
  Verdict,
} from './domain/comparison'
export type { Match, MatchAnswer, MatchRefusal } from './domain/match'
export type {
  Band,
  PlannedDay,
  PlannedStep,
  PlannedWorkout,
  WorkoutsPlanned,
} from './domain/workout'
export type { Explanation } from './app/explain-activity'
/** How many days from its own an Activity may stand in for a Workout. */
export { REPLACES_WITHIN_DAYS } from './app/explain-activity'
export type { QuestionAnswered } from './app/answer-question'
export type {
  ActivityQuestion,
  QuestionAnswer,
  QuestionReason,
} from './domain/question'
export type { Rating } from './app/rate-effort'
export type { Hiding } from './app/hide-bests'
export type { ReviewReason } from './domain/review'
export type { Matched } from './app/match-activities'
export { MATCH_WINDOW_DAYS } from './app/match-activities'
export { missedWorkoutsOf } from './queries/missed-workouts'
export { noteMissedWorkout } from './adapters/missed-workouts-postgres'
export type { MissedReason } from './app/ports'
export {
  activitiesDoing,
  liftedSince,
  trainedOn,
  trainingLoadDoneBetween,
  workoutDoneOn,
  workoutsCompletedBetween,
  workoutsDoneBetween,
} from './queries/workouts-done'
export {
  newestActivityStoredOf,
  type RecentActivity,
  recentActivitiesOf,
  type StoredActivity,
  storedActivitiesOf,
} from './queries/support'
export {
  type ActivityChanges,
  type ChangedActivity,
  activitiesOf,
  activitiesOfRange,
  type ActivityOfRange,
  activityBestsBetween,
  activitiesOnDaysBetween,
  activitiesStartedBetween,
  activityChangesAfter,
  activitiesWithMatchesBetween,
  measuredActivitiesBetween,
  type StoredPosition,
  trainingLoadsBetween,
} from './queries/activities'

/**
 * Stores Activities no Provider sent, such as a Synthetic Athlete's, each
 * once by its ID. It asks for no matching, and the jobs Worker never acts for
 * a Synthetic Athlete, so theirs are matched only by calling `matchActivities`.
 */
export const recordActivities = (
  athlete: AthleteScope,
  activities: readonly NewActivity[]
): Promise<number> => postgresAthletesActivities(athlete).record(activities)

/** Stores each Activity once under its Provider's ID, replacing what it held when the Provider changed it. */
export const recordActivitiesFrom = (
  athlete: AthleteScope,
  source: ActivitySource,
  activities: readonly ProviderActivity[],
  options?: { readonly notRemovedAfter?: number }
): Promise<number> =>
  postgresAthletesActivities(athlete).recordFrom(source, activities, options)

/** Removes the Activities a Provider deleted, so the phone's next Update removes them too. */
export const removeActivitiesFrom = (
  athlete: AthleteScope,
  provider: string,
  providerActivityIds: readonly string[]
): Promise<number> =>
  postgresAthletesActivities(athlete).removeFrom(provider, providerActivityIds)

/** Removes what any other account at the Provider sent, as when the Athlete connects another account there. */
export const removeActivitiesOfOtherAccounts = (
  athlete: AthleteScope,
  source: ActivitySource
): Promise<number> =>
  postgresAthletesActivities(athlete).removeOtherAccounts(source)

/** Marks what the Provider sent before its account was kept as this account's, while TrainWise still knows which it was. */
export const claimActivitiesOfUnknownAccount = (
  athlete: AthleteScope,
  source: ActivitySource
): Promise<void> => postgresAthletesActivities(athlete).claimUnknown(source)

/** The last place the Athlete's Update has handed out, to tell later removals from earlier ones. */
export const updatePositionOf = (athlete: AthleteScope): Promise<number> =>
  postgresAthletesActivities(athlete).position()

/** Gives a place in the Update to every row still without one. */
export const numberWaitingActivities = (athlete: AthleteScope): Promise<void> =>
  postgresAthletesActivities(athlete).numberWaiting()

/**
 * Matches the Athlete's Activities to the Workouts `workoutsPlanned` gives,
 * over the last weeks and any days given, and marks the Workouts whose day
 * has ended in `timeZone`, or everywhere without one, missed. Safe to repeat.
 */
export const matchActivities = (
  athlete: AthleteScope,
  workoutsPlanned: WorkoutsPlanned,
  timeZone: string | null,
  stored?: { readonly from: string; readonly until: string }
): Promise<Matched> =>
  matching.matchActivities(
    {
      matches: postgresAthletesMatches(athlete),
      questions: postgresAthletesQuestions(athlete),
      workoutsPlanned,
      now: () => new Date(),
      timeZone,
      asks: async () => (await coachSettingsOf(athlete)).lookAtActivities,
      reviews: outboxWorkoutReviews(athlete),
    },
    stored
  )

// What asking for a Workout Review reads, today taken where the Athlete is.
const reviewPortsOf = (
  athlete: AthleteScope,
  workoutsPlanned: WorkoutsPlanned,
  timeZone: string | null
): ReviewPorts => {
  const now = new Date()
  return {
    matches: postgresAthletesMatches(athlete),
    questions: postgresAthletesQuestions(athlete),
    workoutsPlanned,
    reviews: outboxWorkoutReviews(athlete),
    today: () => dayWhere(now, timeZone),
    asks: async () => (await coachSettingsOf(athlete)).lookAtActivities,
  }
}

/** Why an Activity matched to its Workout stands out, for its Workout Review, with its day; null for one matched to none without asking. */
export const whyActivityStandsOut = (
  athlete: AthleteScope,
  activityId: string,
  workoutsPlanned: WorkoutsPlanned
): Promise<{
  readonly day: string
  readonly reasons: readonly ReviewReason[]
} | null> =>
  whyItStandsOut(
    { matches: postgresAthletesMatches(athlete), workoutsPlanned },
    activityId
  )

/** The Athlete's answer to what an unmatched Activity was, as the `explainActivity` Command carries it. */
export const explainActivity = (
  athlete: AthleteScope,
  explanation: Explanation,
  workoutsPlanned: WorkoutsPlanned
): Promise<MatchAnswer> =>
  explaining.explainActivity(
    { matches: postgresAthletesMatches(athlete), workoutsPlanned },
    explanation
  )

/** The newest of the Athlete's Activities from the Provider still to be measured, at most `limit`. */
export const activitiesToMeasure = (
  athlete: AthleteScope,
  provider: string,
  limit: number
): Promise<ActivityToMeasure[]> =>
  postgresAthletesActivities(athlete).toMeasure(provider, limit)

/** Stores what measuring found and marks each measured, sending the phone only what changed. */
export const recordActivityMeasures = (
  athlete: AthleteScope,
  provider: string,
  measured: readonly MeasuredActivity[]
): Promise<number> =>
  postgresAthletesActivities(athlete).recordMeasures(provider, measured)

/** How hard the Athlete says an Activity felt, as the `rateEffort` Command carries it; one that changes what its Workout Review says asks the Coach to add to it. */
export const rateEffort = async (
  athlete: AthleteScope,
  given: Rating,
  workoutsPlanned: WorkoutsPlanned
): Promise<MatchAnswer> =>
  rating.rateEffort(
    {
      ...reviewPortsOf(athlete, workoutsPlanned, await timeZoneOf(athlete)),
      efforts: postgresAthletesEfforts(athlete),
    },
    given
  )

/** Hides an Activity's Best Efforts from the Athlete's bests, or brings them back, as the `hideBests` Command carries it. */
export const hideBests = (
  athlete: AthleteScope,
  given: Hiding
): Promise<MatchAnswer> => hiding.hideBests(postgresHiddenBests(athlete), given)

/**
 * The Athlete's answer to the question about an Activity, as the
 * `answerActivityQuestion` Command carries it, made at `createdAt`; "it hurt"
 * goes to `reportPain`, the pain rule planning owns. A kept answer asks for
 * the Workout Review of an Activity that stands out.
 */
export const answerActivityQuestion = <Pain extends { readonly id: string }>(
  athlete: AthleteScope,
  answered: QuestionAnswered<Pain>,
  { createdAt }: { readonly createdAt: Date },
  {
    reportPain,
    timeZone,
    workoutsPlanned,
  }: {
    readonly reportPain: (pain: Pain) => Promise<void>
    readonly timeZone: string | null
    readonly workoutsPlanned: WorkoutsPlanned
  }
): Promise<MatchAnswer> =>
  answering.answerQuestion(
    {
      ...reviewPortsOf(athlete, workoutsPlanned, timeZone),
      questions: postgresAthletesQuestions(athlete),
      reportPain,
      timeZone,
    },
    answered,
    createdAt
  )

/** Deletes every Activity of an Athlete whose account is erased, what each matched, how hard each felt, the questions asked and their answers, the Workouts they missed, the IDs of those removed, and their place in the Update. */
export const trainingEraser = eraserOf(
  activityMatches,
  activityQuestions,
  missedWorkouts,
  perceivedEfforts,
  activitiesTable,
  removedActivities,
  updateCounters
)

export const trainingCopier: Copier = [
  copied(activitiesTable),
  copied(removedActivities),
  copied(activityMatches),
  copied(missedWorkouts),
  copied(perceivedEfforts),
  copied(activityQuestions),
]
