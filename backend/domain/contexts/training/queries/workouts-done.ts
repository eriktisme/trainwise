import { and, eq, inArray } from 'drizzle-orm'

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
