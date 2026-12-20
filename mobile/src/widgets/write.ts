import * as Sentry from '@sentry/react-native'
import { AppState, Platform } from 'react-native'

import { type Database, onClose } from '@/db/database'
import { activities, workoutDeliveries } from '@/db/schema'
import { readGoalEvents } from '@/goal-events/rows'
import { readMissed, readSeasonPlans } from '@/plan/rows'
import { readTimeOff } from '@/time-off/list'

import { widgetTimeline } from './today-entries'
import TodayWidget from './today-widget'
import { SIGNED_OUT } from './widget-props'

// The widget is iOS only; elsewhere there is nothing to write to.
const writes = Platform.OS === 'ios'

const report = (error: unknown) => Sentry.captureException(error)

/** Writes the Today widget the next week from what the phone holds, as Home reads it. */
export const writeWidget = (db: Database): void => {
  if (!writes) return
  try {
    const timeline = widgetTimeline(
      {
        plan: readSeasonPlans(db).current,
        goalEvents: readGoalEvents(db).map(({ id, name, priority }) => ({
          id,
          name,
          priority,
        })),
        missed: readMissed(db),
        timeOff: readTimeOff(db),
        activities: db.select().from(activities).all(),
        deliveries: db.select().from(workoutDeliveries).all(),
      },
      new Date()
    )
    TodayWidget.updateTimeline(
      timeline.map(({ date, props }) => ({ date, props: { ...props } }))
    )
  } catch (error) {
    report(error)
  }
}

/**
 * Keeps the Today widget current while the person's database is open: on
 * opening it, each time the app comes to the front, and after each Update,
 * which calls `writeWidget`. Closing it, on signing out or deleting the
 * account, leaves the widget showing the signed-out line and no Workout.
 */
export const followWidget = (db: Database): void => {
  if (!writes) return
  writeWidget(db)
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') writeWidget(db)
  })
  onClose(db, () => {
    subscription.remove()
    try {
      TodayWidget.updateTimeline([
        { date: new Date(), props: { ...SIGNED_OUT } },
      ])
    } catch (error) {
      report(error)
    }
  })
}
