// An IANA name such as Europe/Amsterdam or UTC; offsets such as +02:00 are not a place, so they are refused.
const IANA_NAME = /^[A-Za-z][\w+-]*(?:\/[\w+-]+){0,2}$/

// One formatter per zone, since making one costs far more than using it; a runtime knows a few hundred zones at most.
const formatters = new Map<string, Intl.DateTimeFormat>()

const formatterFor = (timeZone: string): Intl.DateTimeFormat => {
  const known = formatters.get(timeZone)
  if (known !== undefined) return known
  const made = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  formatters.set(timeZone, made)
  return made
}

/** The calendar day, as YYYY-MM-DD, that it is at `at` in `timeZone`. */
export const dayIn = (at: Date, timeZone: string): string => {
  const parts = formatterFor(timeZone).formatToParts(at)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((each) => each.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

const clocks = new Map<string, Intl.DateTimeFormat>()

/** The time on the 24-hour clock, as HH:MM, that it is at `at` in `timeZone`. */
export const clockIn = (at: Date, timeZone: string): string => {
  let clock = clocks.get(timeZone)
  if (clock === undefined) {
    clock = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    clocks.set(timeZone, clock)
  }
  return clock.format(at)
}

/** The time zone as the runtime spells it, so `europe/amsterdam` is `Europe/Amsterdam`, or undefined for anything it does not know as an IANA zone. */
export const knownTimeZone = (value: string): string | undefined => {
  if (value.length > 64 || !IANA_NAME.test(value)) return undefined
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: value,
    }).resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

/** UTC+14, Kiritimati's offset, where a day begins first: the zone TrainWise counts in for an Athlete whose phone never sent one. */
export const FURTHEST_EAST = 'Etc/GMT-14'

/** UTC-12, where a day ends last: the zone of the earliest day it is anywhere. */
export const FURTHEST_WEST = 'Etc/GMT+12'

/** The Athlete's today in their time zone, or with none, the day it is furthest east, so no change reaches a day begun anywhere. */
export const todayFor = (now: Date, timeZone: string | null): string =>
  dayIn(now, timeZone ?? FURTHEST_EAST)

/**
 * The zone the days of what an Athlete recorded are counted in, such as the
 * day an Activity started or a night ended: theirs, or with none, UTC, whose
 * date never falls after their today furthest east.
 */
export const recordedZone = (timeZone: string | null | undefined): string =>
  timeZone ?? 'UTC'

/** The date in UTC, for what is counted the same for every Athlete, such as a nightly run, a month of the Spend Cap or a window with a day to spare either side. */
export const utcDayOf = (at: Date | number): string =>
  new Date(at).toISOString().slice(0, 10)

/** An instant as ISO 8601 text in UTC, for storing or sending it; never cut it into a day, which dayIn does. */
export const isoInstant = (at: Date | number): string =>
  new Date(at).toISOString()
