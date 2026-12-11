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

// Kiritimati, UTC+14, is the first place a day begins.
const FURTHEST_EAST_MS = 14 * 60 * 60 * 1000

/** The Athlete's today in their time zone, or with none, the day it is furthest east, so no change reaches a day begun anywhere. */
export const todayFor = (now: Date, timeZone: string | null): string =>
  timeZone === null
    ? new Date(now.getTime() + FURTHEST_EAST_MS).toISOString().slice(0, 10)
    : dayIn(now, timeZone)
