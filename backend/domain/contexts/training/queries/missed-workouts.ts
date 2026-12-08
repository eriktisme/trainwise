import { and, asc, eq, gte } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { MissedWorkout } from '../app/ports'
import { missedWorkouts } from '../adapters/tables'

/** The Athlete's Missed Workouts, earliest first, from a day on when given one. */
export const missedWorkoutsOf = (
  { tx, athleteId }: AthleteScope,
  from?: string
): Promise<MissedWorkout[]> =>
  tx
    .select({
      workoutId: missedWorkouts.workoutId,
      date: missedWorkouts.date,
      sport: missedWorkouts.sport,
    })
    .from(missedWorkouts)
    .where(
      and(
        eq(missedWorkouts.athleteId, athleteId),
        from === undefined ? undefined : gte(missedWorkouts.date, from)
      )
    )
    .orderBy(asc(missedWorkouts.date), asc(missedWorkouts.workoutId))
