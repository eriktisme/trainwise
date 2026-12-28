import { formatDayOfYear } from '@/format/format'

/** How long the App Store's introductory offer is free, as step 8i of first_deploy.md sets it. */
export const TRIAL_DAYS = 14

// Apple counts hours, which a day the clocks change has 23 or 25 of.
const DAY_MS = 24 * 60 * 60 * 1000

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
export const cancelBy = (endsAt: Date): Date =>
  daysBefore(new Date(endsAt.getTime() - DAY_MS), 1)

/** Whether Apple may have billed what follows a period, up to 24 hours before it ends. */
export const mayBeCharged = (endsAt: Date, now: Date): boolean =>
  now.getTime() >= endsAt.getTime() - DAY_MS

/** The start of this minute, not of the day: a trial counts hours from the moment it starts. */
export const thisMinute = (at: Date): Date =>
  new Date(Math.floor(at.getTime() / 60_000) * 60_000)

/** The days that matter for a trial started now, in words. */
export const trialDays = (now: Date) => {
  const endsAt = new Date(now.getTime() + TRIAL_DAYS * DAY_MS)
  return {
    remindOn: formatDayOfYear(daysBefore(endsAt, REMIND_DAYS_BEFORE), now),
    cancelBy: formatDayOfYear(cancelBy(endsAt), now),
    endsOn: formatDayOfYear(endsAt, now),
    yearLaterOn: formatDayOfYear(
      new Date(endsAt.getFullYear() + 1, endsAt.getMonth(), endsAt.getDate()),
      now
    ),
  }
}
