import type { WorkoutReviewState } from '@repo/contracts'
import { asc, desc, eq, inArray, isNotNull } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import { readGoalEvents } from '@/goal-events/rows'
import type { Apply } from '@/outbox/replay'
import { readSeasonPlans } from '@/plan/rows'
import { workoutTitle } from '@/plan/workout'
import type { PhoneDatabase } from '@/update/update'

import type { ReviewedActivity, ReviewState, ReviewTurn } from './view'

const toDate = (at: string | null) => (at === null ? null : new Date(at))

/** Replaces both copies with the last Update page's list, which carries every Workout Review the Athlete read or dismissed. */
export const replaceWorkoutReviews = (
  tx: PhoneDatabase,
  given: readonly WorkoutReviewState[]
): void => {
  for (const table of [schema.confirmedWorkoutReviews, schema.workoutReviews]) {
    clearTable(tx, table)
    for (const { activityId, readAt, dismissedAt } of given)
      tx.insert(table)
        .values({
          activityId,
          readAt: toDate(readAt),
          dismissedAt: toDate(dismissedAt),
        })
        .run()
  }
}

// The first time counts, as TrainWise keeps it, so a replay never moves it.
const mark =
  (field: 'readAt' | 'dismissedAt') =>
  (tx: PhoneDatabase, { activityId }: { readonly activityId: string }) => {
    const held = tx
      .select()
      .from(schema.workoutReviews)
      .where(eq(schema.workoutReviews.activityId, activityId))
      .get()
    if (held?.[field] != null) return
    const set = { [field]: new Date() }
    tx.insert(schema.workoutReviews)
      .values({ activityId, ...set })
      .onConflictDoUpdate({ target: schema.workoutReviews.activityId, set })
      .run()
  }

export const applyReadWorkoutReview: Apply<'readWorkoutReview'> = mark('readAt')

export const applyDismissWorkoutReview: Apply<'dismissWorkoutReview'> =
  mark('dismissedAt')

/** Every Coach turn TrainWise asked for about an Activity, oldest first. */
const readReviewTurns = (db: PhoneDatabase): ReviewTurn[] =>
  db
    .select()
    .from(schema.coachTurns)
    .where(isNotNull(schema.coachTurns.activityId))
    .orderBy(asc(schema.coachTurns.askedAt), asc(schema.coachTurns.id))
    .all()
    .flatMap(({ activityId, ...turn }) =>
      activityId === null ? [] : [{ ...turn, activityId }]
    )

/** The Workout Reviews' turns, what the Athlete did with each, their Activities newest first, and the Workout each carried out. */
export const readReviewInputs = (db: PhoneDatabase) => {
  const turns = readReviewTurns(db)
  const ids = [...new Set(turns.map(({ activityId }) => activityId))]
  const activities: ReviewedActivity[] =
    ids.length === 0
      ? []
      : db
          .select()
          .from(schema.activities)
          .where(inArray(schema.activities.id, ids))
          .orderBy(desc(schema.activities.startedAt))
          .all()
  const { current } = readSeasonPlans(db)
  const workouts = new Map(
    (current?.phases ?? [])
      .flatMap(({ weeks }) => weeks.flatMap((week) => week.workouts))
      .flatMap((workout) =>
        workout.id === null ? [] : [[workout.id, workout] as const]
      )
  )
  const goalEvents = new Map(
    readGoalEvents(db).map(({ id, name }) => [id, name])
  )
  const workoutOf = ({ match }: ReviewedActivity) => {
    const workout =
      match !== null && 'workoutId' in match
        ? workouts.get(match.workoutId)
        : undefined
    return workout === undefined
      ? undefined
      : workoutTitle(
          workout,
          workout.goalEventId === null
            ? undefined
            : goalEvents.get(workout.goalEventId)
        )
  }
  const states = new Map<string, ReviewState>(
    db
      .select()
      .from(schema.workoutReviews)
      .all()
      .map(({ activityId, ...state }) => [activityId, state])
  )
  return { turns, states, activities, workoutOf }
}

export const WORKOUT_REVIEW_TABLES = [
  schema.coachTurns,
  schema.workoutReviews,
  schema.activities,
  schema.seasonPlanVersions,
  schema.goalEvents,
]
