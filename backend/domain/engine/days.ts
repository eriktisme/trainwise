/** A calendar date in the Athlete's own time zone, as YYYY-MM-DD. */
export type Day = string

const DAY_MS = 24 * 60 * 60 * 1000

export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const

export type Weekday = (typeof WEEKDAYS)[number]

// Parsing a date is slow next to checking a plan, which reads each date many times.
const NUMBERS = new Map<Day, number>()
// Far more days than any season holds, so a long-lived Worker never grows it without end.
const MOST_KNOWN = 20_000

/** Days since 1970-01-01, so dates add and compare as whole numbers. */
export const dayNumber = (day: Day): number => {
  const known = NUMBERS.get(day)
  if (known !== undefined) return known
  const parsed = Date.parse(`${day}T00:00:00Z`)
  const n = Math.round(parsed / DAY_MS)
  // Date.parse rolls 2027-02-30 over to March, so the date must read back the same.
  if (Number.isNaN(parsed) || dayOf(n) !== day)
    throw new Error(`${day} is not a calendar date.`)
  if (NUMBERS.size >= MOST_KNOWN) NUMBERS.clear()
  NUMBERS.set(day, n)
  return n
}

/*
 * The one place a Day is cut from an instant at UTC midnight, which is day
 * arithmetic rather than a time zone; the lint keeps every other one out.
 */
export const dayOf = (n: number): Day =>
  new Date(n * DAY_MS).toISOString().slice(0, 10)

/** The day `days` after `day`, or before it when negative. */
export const addDays = (day: Day, days: number): Day =>
  dayOf(dayNumber(day) + days)

/** Orders text by its code points, the same on every machine, unlike localeCompare. */
export const byText = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0

// 1970-01-01 was a Thursday, so it is day 3 of its week.
export const weekdayIndex = (n: number): number => (((n + 3) % 7) + 7) % 7

export const mondayOf = (n: number): number => n - weekdayIndex(n)

export const SHORT_WEEKDAYS = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
] as const
