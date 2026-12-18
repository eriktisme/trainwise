import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { HiddenBests } from '../app/ports'
import { numberChanges } from './postgres'
import { activities } from './tables'

export const postgresHiddenBests = ({
  tx,
  athleteId,
}: AthleteScope): HiddenBests => {
  const ofActivity = (activityId: string) =>
    and(eq(activities.athleteId, athleteId), eq(activities.id, activityId))
  return {
    of: async (activityId) => {
      const [held] = await tx
        .select({
          bestsHidden: activities.bestsHidden,
          hiddenEfforts: activities.hiddenEfforts,
        })
        .from(activities)
        .where(ofActivity(activityId))
        .for('update')
      return held
    },
    keep: async (activityId, { bestsHidden, hiddenEfforts }) => {
      // Numbered again, so the phone's next Update brings the Activity with it.
      await tx
        .update(activities)
        .set({ bestsHidden, hiddenEfforts, storedSeq: null })
        .where(ofActivity(activityId))
      await numberChanges(tx, athleteId)
    },
  }
}
