import { and, count, eq, isNull } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesGoalEvents } from '../app/ports'
import { toDetails, toGoalEvent } from './rows'
import { forecasts, goalEvents } from './tables'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesGoalEvents = ({
  tx,
  athleteId,
}: AthleteScope): AthletesGoalEvents => {
  const theirs = (id: string) =>
    and(eq(goalEvents.athleteId, athleteId), eq(goalEvents.id, id))
  return {
    find: async (id) => {
      const [row] = await tx
        .select()
        .from(goalEvents)
        .where(and(theirs(id), isNull(goalEvents.removedAt)))
      return row === undefined ? null : toGoalEvent(row)
    },
    count: async () => {
      const [row] = await tx
        .select({ live: count() })
        .from(goalEvents)
        .where(
          and(eq(goalEvents.athleteId, athleteId), isNull(goalEvents.removedAt))
        )
      return row?.live ?? 0
    },
    add: async (event) => {
      await tx
        .insert(goalEvents)
        .values({ id: event.id, athleteId, ...toDetails(event) })
    },
    change: async (event) => {
      await tx.update(goalEvents).set(toDetails(event)).where(theirs(event.id))
    },
    // The Goal Event first, which waits for Forecasts being worked out, so none they keep stays behind.
    remove: async (id) => {
      await tx.delete(goalEvents).where(theirs(id))
      await tx
        .delete(forecasts)
        .where(
          and(eq(forecasts.athleteId, athleteId), eq(forecasts.goalEventId, id))
        )
    },
  }
}
