import { readSeasonPlans } from '@/plan/rows'
import { addDays, dateOf, dayOf } from '@/plan/days'
import { weeksOf } from '@/plan/week'
import { workoutDetail, workoutTitle } from '@/plan/workout'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import { afterQuiet, atClock, readCoachSettings } from './coach-settings'
import type { Notifier } from './notice'

/** One daily reminder, posted at `at` with the phone closed or open. */
export interface Reminder {
  readonly at: Date
  readonly title: string
  readonly body: string
}

/** How many days ahead are scheduled, so a phone left unopened for a while still reminds. */
export const REMINDER_DAYS = 7

/**
 * The daily reminders to schedule from now: one on each of the next days
 * the current Season Plan has a Workout, at the Athlete's time, or when
 * their quiet hours end if it falls in them; none while the reminder is off.
 */
export const remindersOf = (db: PhoneDatabase, now: Date): Reminder[] => {
  const settings = readCoachSettings(db)
  const plan = readSeasonPlans(db).current
  if (!settings.dailyReminder || plan === undefined) return []
  const workouts = weeksOf(plan.phases, plan.exerciseLists).flatMap(
    (week) => week.workouts
  )
  const names = new Map(
    db
      .select({ id: schema.goalEvents.id, name: schema.goalEvents.name })
      .from(schema.goalEvents)
      .all()
      .map(({ id, name }) => [id, name])
  )
  const today = dayOf(now)
  return Array.from({ length: REMINDER_DAYS }, (_, at) => addDays(today, at))
    .flatMap((day) => {
      const planned = workouts.filter((workout) => workout.date === day)
      const [first] = planned
      if (first === undefined) return []
      const titles = planned.map((workout) =>
        workoutTitle(
          workout,
          workout.goalEventId === null
            ? undefined
            : names.get(workout.goalEventId)
        )
      )
      return [
        {
          at: afterQuiet(settings, atClock(dateOf(day), settings.reminderAt)),
          title: `Today: ${titles.join(' and ')}`,
          body:
            planned.length === 1
              ? workoutDetail(first, undefined) || 'Open TrainWise to see it.'
              : 'Two sessions today. Open TrainWise for both.',
        },
      ]
    })
    .filter(({ at }) => at > now)
}

/**
 * Schedules the daily reminders again from what the phone holds now, after
 * each Update and each change to the Coach Settings. Without permission to
 * notify it takes every reminder away.
 */
export const scheduleReminders = async (
  db: PhoneDatabase,
  notifier: Notifier,
  now: Date
): Promise<void> =>
  notifier.remind(
    (await notifier.permission()) === 'granted' ? remindersOf(db, now) : []
  )
