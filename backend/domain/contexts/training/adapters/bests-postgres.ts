import { and, eq, ne } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { HiddenBests } from '../app/ports'
import { numberChanges } from './postgres'
import { activities } from './tables'

export const postgresHiddenBests = ({
  tx,
  athleteId,
}: AthleteScope): HiddenBests => ({
  hide: async (activityId, hidden) => {
    const ofActivity = and(
      eq(activities.athleteId, athleteId),
      eq(activities.id, activityId)
    )
    // Numbered again, so the phone's next Update brings the Activity with it.
    const changed = await tx
      .update(activities)
      .set({ bestsHidden: hidden, storedSeq: null })
      .where(and(ofActivity, ne(activities.bestsHidden, hidden)))
      .returning({ id: activities.id })
    if (changed.length > 0) {
      await numberChanges(tx, athleteId)
      return true
    }
    const held = await tx
      .select({ id: activities.id })
      .from(activities)
      .where(ofActivity)
    return held.length > 0
  },
})
