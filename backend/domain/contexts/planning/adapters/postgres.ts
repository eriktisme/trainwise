import { and, count, eq, isNull } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesGoalEvents } from '../app/ports'
import { toDetails, toGoalEvent } from './rows'
import { goalEvents } from './tables'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesGoalEvents = ({
  tx,
  athleteId,
}: AthleteScope): AthletesGoalEvents => {
  const theirs = (id: string) =>
    and(eq(goalEvents.athleteId, athleteId), eq(goalEvents.id, id))
  return {
    find: async (id) => {
      const [row] = await tx.select().from(goalEvents).where(theirs(id))
      return row === undefined
        ? null
        : { event: toGoalEvent(row), removed: row.removedAt !== null }
    },
    countLive: async () => {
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
    // Never sets removed_at: the grant on it would let the database un-remove a Goal Event, and only this code forbids that.
    change: async (event) => {
      await tx.update(goalEvents).set(toDetails(event)).where(theirs(event.id))
    },
    remove: async (id, at) => {
      await tx.update(goalEvents).set({ removedAt: at }).where(theirs(id))
    },
  }
}
