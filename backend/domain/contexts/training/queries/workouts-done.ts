import { and, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { activityMatches } from '../adapters/tables'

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
