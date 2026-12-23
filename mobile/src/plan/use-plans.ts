import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { useToday } from '@/time-off/today'
import { ACTIVITY_TABLES } from '@/activities/rows'

import { approving } from './kept-days'
import { readSeasonPlans, SEASON_PLAN_TABLES } from './rows'

const readTrained = (db: Database) =>
  db
    .select({
      startedAt: activities.startedAt,
      durationSeconds: activities.durationSeconds,
      workoutId: activities.workoutId,
      match: activities.match,
    })
    .from(activities)
    .all()

/**
 * The current Season Plan and the Draft as approving would make it, so a
 * screen compares only what approving changes, with what the Athlete trained.
 */
export function usePlans() {
  const db = useDatabase()
  const today = useToday()
  const { current, draft, own } = useLiveQuery(
    readSeasonPlans,
    SEASON_PLAN_TABLES
  )
  const trained = useLiveQuery(readTrained, ACTIVITY_TABLES)
  const done = new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))
  return {
    db,
    today,
    current,
    draft: draft && approving(draft, current, today, trained),
    trained,
    done,
    own,
  }
}
