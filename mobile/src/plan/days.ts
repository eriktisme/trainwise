/*
 * A Season Plan's days are calendar days, YYYY-MM-DD, with no time zone, so
 * they are counted as whole days in UTC and only turned into a local Date to
 * be put into words.
 */

const DAY_MS = 24 * 60 * 60 * 1000

const numberOf = (day: string): number =>
  Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS)

const dayOfNumber = (n: number): string =>
  new Date(n * DAY_MS).toISOString().slice(0, 10)

export const addDays = (day: string, days: number): string =>
  dayOfNumber(numberOf(day) + days)

export const daysBetween = (from: string, to: string): number =>
  numberOf(to) - numberOf(from)

/** The Sunday of the Week after the one `day` is in. */
export const endOfNextWeek = (day: string): string => {
  const n = numberOf(day)
  // Day 0, 1 January 1970, was a Thursday, three days after a Monday.
  return dayOfNumber(n - ((n + 3) % 7) + 13)
}

/** The day as a local Date at midnight, for the format functions. */
export const dateOf = (day: string): Date => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

/** The local Date's calendar day. */
export const dayOf = (at: Date): string =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
