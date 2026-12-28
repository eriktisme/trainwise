import { formatDayOfYear } from '@/format/format'

/** How long the App Store's introductory offer is free, as step 8i of first_deploy.md sets it. */
export const TRIAL_DAYS = 14

/** How long before the trial ends its reminder comes. */
export const REMIND_DAYS_BEFORE = 3

/** The same clock time, this many days before. */
export const daysBefore = (at: Date, days: number): Date =>
  new Date(
    at.getFullYear(),
    at.getMonth(),
    at.getDate() - days,
    at.getHours(),
    at.getMinutes()
  )

/**
 * The last whole day to cancel without paying. Apple bills up to 24 hours
 * before a trial ends, so the day before it is too late for part of the day.
 */
export const cancelBy = (endsAt: Date): Date => daysBefore(endsAt, 2)

/** The days that matter for a trial started now, in words. */
export const trialDays = (now: Date) => {
  const endsAt = daysBefore(now, -TRIAL_DAYS)
  return {
    remindOn: formatDayOfYear(daysBefore(endsAt, REMIND_DAYS_BEFORE), now),
    cancelBy: formatDayOfYear(cancelBy(endsAt), now),
    endsOn: formatDayOfYear(endsAt, now),
  }
}
