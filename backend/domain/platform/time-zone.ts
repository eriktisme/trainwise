// An IANA name such as Europe/Amsterdam or UTC; offsets such as +02:00 are not a place, so they are refused.
const IANA_NAME = /^[A-Za-z][\w+-]*(?:\/[\w+-]+){0,2}$/

/** The calendar day, as YYYY-MM-DD, that it is at `at` in `timeZone`. */
export const dayIn = (at: Date, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((each) => each.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** The time zone as the phone named it, or undefined for anything the runtime does not know as an IANA zone. */
export const knownTimeZone = (value: string): string | undefined => {
  if (value.length > 64 || !IANA_NAME.test(value)) return undefined
  try {
    dayIn(new Date(0), value)
    // Kept as sent rather than as ICU spells it, so an unchanged zone is never written again.
    return value
  } catch {
    return undefined
  }
}
