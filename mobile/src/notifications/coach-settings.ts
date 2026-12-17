import {
  type ClockTime,
  type CoachSettings,
  DEFAULT_COACH_SETTINGS,
} from '@repo/contracts'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export const COACH_SETTINGS_TABLES = [schema.coachSettings]

/** What the Athlete chose, with their unsent change on top, or the defaults before they change any. */
export const readCoachSettings = (db: PhoneDatabase): CoachSettings => {
  const row = db.select().from(schema.coachSettings).get()
  if (row === undefined) return DEFAULT_COACH_SETTINGS
  const { id: _id, ...settings } = row
  return settings
}

/**
 * Which kinds of Notification the Athlete gets. A kind the Coach no longer
 * prepares on its own counts as off, as its switch shows it.
 */
export const notifies = (settings: CoachSettings) => ({
  proposal: settings.notifyProposals && settings.prepareProposals,
  question: settings.notifyQuestions && settings.lookAtActivities,
  checkIn: settings.notifyCheckIns,
  insight: settings.notifyInsights,
  weeklyReview: settings.notifyWeeklyReview,
  workoutReview: settings.notifyWorkoutReviews && settings.lookAtActivities,
})

const minutesOf = (time: ClockTime): number => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return hours * 60 + minutes
}

/** The local moment of a day at a clock time. */
export const atClock = (day: Date, time: ClockTime): Date => {
  const minutes = minutesOf(time)
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    Math.floor(minutes / 60),
    minutes % 60
  )
}

/** Whether `at` falls in the Athlete's quiet hours, on the phone's own clock; they may cross midnight. */
export const isQuiet = (settings: CoachSettings, at: Date): boolean => {
  if (!settings.quietHours) return false
  const from = minutesOf(settings.quietFrom)
  const until = minutesOf(settings.quietUntil)
  const now = at.getHours() * 60 + at.getMinutes()
  if (from === until) return false
  return from < until ? now >= from && now < until : now >= from || now < until
}

/** `at`, or when the quiet hours it falls in end, which may be the next day. */
export const afterQuiet = (settings: CoachSettings, at: Date): Date => {
  if (!isQuiet(settings, at)) return at
  const end = atClock(at, settings.quietUntil)
  return end > at
    ? end
    : atClock(
        new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1),
        settings.quietUntil
      )
}

/** When quiet hours hold a Notification due now until, or null when it may come now. */
export const heldUntil = (settings: CoachSettings, now: Date): Date | null =>
  isQuiet(settings, now) ? afterQuiet(settings, now) : null
