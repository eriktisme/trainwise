const TIME = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
})

const DAY = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
})

/** In UTC, like the logs in Grafana, so a line and a log are compared as they are. */
export const formatTime = (at: string): string => TIME.format(new Date(at))

export const formatDay = (at: string): string => DAY.format(new Date(at))

const WEEKDAY = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** A calendar day, given as YYYY-MM-DD, with its weekday, such as Tuesday 29 December 2026. */
export const formatWeekday = (day: string): string =>
  WEEKDAY.format(new Date(day))

/** The time on the 24-hour clock where the Athlete is, such as 07:05. */
export const formatClock = (at: string, timeZone: string): string =>
  new Intl.DateTimeFormat('en-GB', {
    timeStyle: 'short',
    timeZone,
  }).format(new Date(at))

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

/** A calendar day, given as YYYY-MM-DD, such as 1 January; read and written in UTC, so it never moves a day. */
export const formatDate = (day: string): string => DATE.format(new Date(day))
