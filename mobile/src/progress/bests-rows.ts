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
      hiddenEfforts: activities.hiddenEfforts,
    })
    .from(activities)
    .where(inArray(activities.sport, ['running', 'cycling']))
    .all()

export const BESTS_TABLES = [activities]

/** What `hideBests` shows at once: all the Activity's efforts, or with `measure` one of them, out of the bests or back in, as the server keeps them. */
export const applyHideBests: Apply<'hideBests'> = (
  tx,
  { activityId, hidden, measure }
) => {
  const ofActivity = eq(activities.id, activityId)
  if (measure === undefined) {
    tx.update(activities).set({ bestsHidden: hidden }).where(ofActivity).run()
    return
  }
  const held = tx
    .select({ hiddenEfforts: activities.hiddenEfforts })
    .from(activities)
    .where(ofActivity)
    .get()
  if (held === undefined) return
  const others = held.hiddenEfforts.filter(
    (each) => Math.abs(each - measure) >= 1
  )
  tx.update(activities)
    .set({ hiddenEfforts: hidden ? [...others, measure] : others })
    .where(ofActivity)
    .run()
}
