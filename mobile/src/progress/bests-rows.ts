import { eq, inArray } from 'drizzle-orm'

import type { Database } from '@/db/database'
import { activities } from '@/db/schema'
import type { Apply } from '@/outbox/replay'

import type { BestsActivity } from './bests'

/** The runs and rides, measured or not, which the bests are found from. */
export const readBestsActivities = (db: Database): BestsActivity[] =>
  db
    .select({
      id: activities.id,
      sport: activities.sport,
      startedAt: activities.startedAt,
      bestEfforts: activities.bestEfforts,
      powerCurve: activities.powerCurve,
      bestsHidden: activities.bestsHidden,
    })
    .from(activities)
    .where(inArray(activities.sport, ['running', 'cycling']))
    .all()

export const BESTS_TABLES = [activities]

/** What `hideBests` shows at once: the Activity's efforts out of the bests, or back in. */
export const applyHideBests: Apply<'hideBests'> = (
  tx,
  { activityId, hidden }
) => {
  tx.update(activities)
    .set({ bestsHidden: hidden })
    .where(eq(activities.id, activityId))
    .run()
}
