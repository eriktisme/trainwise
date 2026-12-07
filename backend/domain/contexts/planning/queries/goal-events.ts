import { and, asc, eq, isNull } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { GoalEvent } from '../domain/goal-event'
import { toGoalEvent } from '../adapters/rows'
import { goalEvents } from '../adapters/tables'

/** The Athlete's Goal Events that are not removed, soonest first. */
export const goalEventsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<GoalEvent[]> => {
  const rows = await tx
    .select()
    .from(goalEvents)
    .where(
      and(eq(goalEvents.athleteId, athleteId), isNull(goalEvents.removedAt))
    )
    .orderBy(asc(goalEvents.date), asc(goalEvents.id))
  return rows.map(toGoalEvent)
}
