import { and, eq, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesEfforts } from '../app/ports'
import { numberChanges } from './postgres'
import { activities, perceivedEfforts } from './tables'

export const postgresAthletesEfforts = ({
  tx,
  athleteId,
}: AthleteScope): AthletesEfforts => {
  const ofActivity = (activityId: string) =>
    and(
      eq(perceivedEfforts.athleteId, athleteId),
      eq(perceivedEfforts.activityId, activityId)
    )
  return {
    hasActivity: async (activityId) => {
      const [row] = await tx
        .select({ id: activities.id })
        .from(activities)
        .where(
          and(
            eq(activities.athleteId, athleteId),
            eq(activities.id, activityId)
          )
        )
      return row !== undefined
    },
    rate: async (activityId, effort) => {
      const changed =
        effort === null
          ? await tx
              .delete(perceivedEfforts)
              .where(ofActivity(activityId))
              .returning({ effort: perceivedEfforts.effort })
          : await tx
              .insert(perceivedEfforts)
              .values({ activityId, athleteId, effort })
              .onConflictDoUpdate({
                target: [
                  perceivedEfforts.athleteId,
                  perceivedEfforts.activityId,
                ],
                set: { effort, ratedAt: sql`now()` },
                setWhere: sql`${perceivedEfforts.effort} <> ${effort}`,
              })
              .returning({ effort: perceivedEfforts.effort })
      if (changed.length === 0) return
      // Numbered again, so the phone's next Update brings the Activity with its effort.
      await tx
        .update(activities)
        .set({ storedSeq: null })
        .where(
          and(
            eq(activities.athleteId, athleteId),
            eq(activities.id, activityId)
          )
        )
      await numberChanges(tx, athleteId)
    },
  }
}
