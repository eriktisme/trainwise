import { and, asc, eq, gte, isNull } from 'drizzle-orm'

import type { AthleteScope, Transaction } from '@/domain/db/connection'

import type { GoalEvent } from '../domain/goal-event'
import { toGoalEvent } from '../adapters/rows'
import { goalEvents } from '../adapters/tables'

/** The Athlete's Goal Events, soonest first, without any an older deploy marked removed. */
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

/** Every real Athlete with a Goal Event on `from` or later; run as trainwise_jobs, which reads of Goal Events only their Athlete and date. */
export const athletesWithGoalEventsFrom = async (
  tx: Transaction,
  from: string
): Promise<string[]> =>
  (
    await tx
      .selectDistinct({ athleteId: goalEvents.athleteId })
      .from(goalEvents)
      .where(gte(goalEvents.date, from))
  ).map((row) => row.athleteId)
