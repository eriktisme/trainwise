import { and, asc, eq, gte } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { MissedReason, MissedWorkout } from '../app/ports'
import { missedWorkouts } from '../adapters/tables'

/** The Athlete's Missed Workouts, earliest first, from a day on when given one, with how planning answered each without a Proposal. */
export const missedWorkoutsOf = (
  { tx, athleteId }: AthleteScope,
  from?: string
): Promise<(MissedWorkout & { readonly reasons: readonly MissedReason[] })[]> =>
  tx
    .select({
      workoutId: missedWorkouts.workoutId,
      date: missedWorkouts.date,
      sport: missedWorkouts.sport,
      reasons: missedWorkouts.reasons,
    })
    .from(missedWorkouts)
    .where(
      and(
        eq(missedWorkouts.athleteId, athleteId),
        from === undefined ? undefined : gte(missedWorkouts.date, from)
      )
    )
    .orderBy(asc(missedWorkouts.date), asc(missedWorkouts.workoutId))
