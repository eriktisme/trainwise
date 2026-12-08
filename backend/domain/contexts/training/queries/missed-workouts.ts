import { and, asc, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { MissedWorkout } from '../app/ports'
import { missedWorkouts } from '../adapters/tables'

/** The Athlete's Missed Workouts, earliest first. */
export const missedWorkoutsOf = ({
  tx,
  athleteId,
}: AthleteScope): Promise<MissedWorkout[]> =>
  tx
    .select({
      workoutId: missedWorkouts.workoutId,
      date: missedWorkouts.date,
      sport: missedWorkouts.sport,
    })
    .from(missedWorkouts)
    .where(and(eq(missedWorkouts.athleteId, athleteId)))
    .orderBy(asc(missedWorkouts.date), asc(missedWorkouts.workoutId))
