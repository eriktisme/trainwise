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

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

/** A calendar day, given as YYYY-MM-DD, such as 1 January; read and written in UTC, so it never moves a day. */
export const formatDate = (day: string): string => DATE.format(new Date(day))
