import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm'

import type { AthleteScope, ConsoleScope } from '@/domain/db/connection'

import { dayOfActivity } from '../adapters/matches-postgres'
import { activities, activityMatches } from '../adapters/tables'
import type { ActivityExercise } from '../domain/activity'

/** Whether an Activity carried out, or stood in for, one of the Athlete's Workouts on `day`. */
export const workoutDoneOn = async (
  { tx, athleteId }: AthleteScope,
  day: string
): Promise<boolean> => {
  const [done] = await tx
    .select({ activityId: activityMatches.activityId })
    .from(activityMatches)
    .where(
      and(
        eq(activityMatches.athleteId, athleteId),
        eq(activityMatches.workoutDate, day),
        inArray(activityMatches.status, ['matched', 'replaced'])
      )
    )
    .limit(1)
  return done !== undefined
}

/** The strength Activities since a time that say what was lifted, newest first, each by the day the Athlete did it. */
export const liftedSince = async (
  { tx, athleteId }: AthleteScope,
  since: Date
): Promise<{ on: string; exercises: readonly ActivityExercise[] }[]> => {
  const rows = await tx
    .select({ on: dayOfActivity, exercises: activities.exercises })
    .from(activities)
    .where(
      and(
        eq(activities.athleteId, athleteId),
        eq(activities.sport, 'strength'),
        gte(activities.startedAt, since)
      )
    )
    .orderBy(desc(activities.startedAt))
  return rows.flatMap(({ on, exercises }) =>
    exercises === null ? [] : [{ on, exercises }]
  )
}

/**
 * Whether the Athlete trained on `day`: an Activity carried out one of its
 * Workouts, or one recorded there, matched or not yet, that is training.
 * An Activity waits a moment for matching, so `workoutDoneOn` alone misses it.
 */
export const trainedOn = async (
  athlete: AthleteScope,
  day: string
): Promise<boolean> => {
  if (await workoutDoneOn(athlete, day)) return true
  const [recorded] = await athlete.tx
    .select({ id: activities.id })
    .from(activities)
    .leftJoin(
      activityMatches,
      and(
        eq(activityMatches.athleteId, athlete.athleteId),
        eq(activityMatches.activityId, activities.id)
      )
    )
    .where(
      and(
        eq(activities.athleteId, athlete.athleteId),
        // A day where the Athlete was starts at most 14 hours before, and ends 12 after, the same day in UTC.
        gte(activities.startedAt, sql`(${day}::date - 1)::timestamptz`),
        sql`${activities.startedAt} < (${day}::date + 2)::timestamptz`,
        sql`${dayOfActivity} = ${day}`,
        or(
          isNull(activityMatches.status),
          ne(activityMatches.status, 'not-training')
        )
      )
    )
    .limit(1)
  return recorded !== undefined
}

/** The Workouts from `from` to `until`, both included, that an Activity carried out or stood in for, by their IDs. */
export const workoutsDoneBetween = async (
  { tx, athleteId }: AthleteScope,
  from: string,
  until: string
): Promise<Set<string>> => {
  const rows = await tx
    .select({ workoutId: activityMatches.workoutId })
    .from(activityMatches)
    .where(
      and(
        eq(activityMatches.athleteId, athleteId),
        gte(activityMatches.workoutDate, from),
        lte(activityMatches.workoutDate, until),
        inArray(activityMatches.status, ['matched', 'replaced']),
        isNotNull(activityMatches.workoutId)
      )
    )
  return new Set(rows.flatMap(({ workoutId }) => workoutId ?? []))
}

/** The Workouts from `from` to `until`, both included, that an Activity carried out in full rather than cut short, by their IDs. */
export const workoutsCompletedBetween = async (
  { tx, athleteId }: AthleteScope,
  from: string,
  until: string
): Promise<Set<string>> => {
  const rows = await tx
    .select({ workoutId: activityMatches.workoutId })
    .from(activityMatches)
    .where(
      and(
        eq(activityMatches.athleteId, athleteId),
        gte(activityMatches.workoutDate, from),
        lte(activityMatches.workoutDate, until),
        eq(activityMatches.status, 'matched'),
        isNotNull(activityMatches.workoutId),
        // A match from before comparisons were kept has none, and counts as it always did.
        sql`coalesce(${activityMatches.comparison}->>'completion', 'completed') = 'completed'`
      )
    )
  return new Set(rows.flatMap(({ workoutId }) => workoutId ?? []))
}

/** The Activities that carried out, or stood in for, one of these Workouts, by their IDs. */
export const activitiesDoing = async (
  { tx, athleteId }: AthleteScope,
  workoutIds: readonly string[]
): Promise<Set<string>> => {
  if (workoutIds.length === 0) return new Set()
  const rows = await tx
    .select({ activityId: activityMatches.activityId })
    .from(activityMatches)
    .where(
      and(
        eq(activityMatches.athleteId, athleteId),
        inArray(activityMatches.workoutId, [...workoutIds]),
        inArray(activityMatches.status, ['matched', 'replaced'])
      )
    )
  return new Set(rows.map(({ activityId }) => activityId))
}

/**
 * The Training Load the Athlete did on each day from `from` to `until`, both
 * included, by the day each Activity started where they were, leaving out
 * any they said was not training.
 */
export const trainingLoadDoneBetween = async (
  { tx, athleteId }: AthleteScope | ConsoleScope,
  from: string,
  until: string
): Promise<Map<string, number>> => {
  const rows = await tx
    .select({
      day: dayOfActivity,
      load: sql<number>`sum(${activities.trainingLoad})::float8`,
    })
    .from(activities)
    .leftJoin(
      activityMatches,
      and(
        eq(activityMatches.athleteId, athleteId),
        eq(activityMatches.activityId, activities.id)
      )
    )
    .where(
      and(
        eq(activities.athleteId, athleteId),
        // A day where the Athlete was starts at most 14 hours before, and ends 12 after, the same day in UTC.
        gte(activities.startedAt, sql`(${from}::date - 1)::timestamptz`),
        sql`${activities.startedAt} < (${until}::date + 2)::timestamptz`,
        sql`${dayOfActivity} between ${from} and ${until}`,
        or(
          isNull(activityMatches.status),
          ne(activityMatches.status, 'not-training')
        )
      )
    )
    .groupBy(dayOfActivity)
  return new Map(rows.map(({ day, load }) => [day, load]))
}
