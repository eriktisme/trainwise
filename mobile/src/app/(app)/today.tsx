import { Redirect, useLocalSearchParams } from 'expo-router'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'
import {
  MISSED_TABLES,
  readMissed,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from '@/plan/rows'
import { shownWorkoutId } from '@/widgets/today-entries'

const readDone = (db: Database) =>
  db.select({ workoutId: activities.workoutId }).from(activities).all()

const ACTIVITY_TABLES = [activities]

/**
 * Where the Today widget's link lands: today's Workout, the one the widget
 * shows, or Home on a rest day or with no Workout. Worked out as it opens,
 * so a widget written days ago still opens today.
 */
export default function Today() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const done = useLiveQuery(readDone, ACTIVITY_TABLES)
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const today = useToday()
  const opens = shownWorkoutId(current, dayOf(today), {
    done: new Set(done.flatMap(({ workoutId }) => workoutId ?? [])),
    missed,
  })
  // Only the widget's own word goes on, so PostHog can count its taps.
  const via = from === 'widget' ? { from } : {}
  return (
    <Redirect
      href={
        opens === undefined
          ? { pathname: '/', params: via }
          : { pathname: '/workout/[id]', params: { id: opens, ...via } }
      }
    />
  )
}
