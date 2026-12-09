/*
 * The one place the app turns numbers and dates into words. Fixed to
 * British English and metric on every phone, whatever its region, as the
 * mobile README explains under Numbers and dates.
 */

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
const DAYS = WEEKDAYS.map((day) => day.slice(0, 3))
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const pad = (n: number) => String(n).padStart(2, '0')

// A thousands comma, as in "1,250 km".
const group = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',')

/** "1,037", a whole count with a thousands comma. */
export const formatCount = (n: number): string => group(Math.round(n))

/** "1 h 25", or "53 min" under an hour, to the nearest minute. */
export const formatDuration = (seconds: number): string => {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours === 0) return `${minutes} min`
  return `${hours} h ${pad(minutes % 60)}`
}

/** The same words with no line break inside a duration, before an arrow or before a "·", so large text never starts a line with "h 40" or "· Z2". */
export const keepTogether = (text: string): string =>
  text
    .replace(/(\d) (h|min)\b/g, '$1\u00a0$2')
    .replace(/\bh (\d)/g, 'h\u00a0$1')
    .replaceAll(' →', '\u00a0→')
    .replaceAll(' · ', '\u00a0· ')

/** "850 m" under a kilometre, "12.4 km" under 100, and "312 km" from there. */
export const formatDistance = (meters: number): string => {
  if (Math.round(meters) < 1000) return `${Math.round(meters)} m`
  const tenths = Math.round(meters / 100)
  if (tenths < 1000) return `${(tenths / 10).toFixed(1)} km`
  return `${group(Math.round(meters / 1000))} km`
}

// A no-break space and a word joiner, so a line never breaks inside " /km".
const PER_KILOMETRE = '\u00a0/\u2060km'

/** "4:38", minutes and seconds of a pace, to the nearest second. */
const formatPaceClock = (secondsPerKilometre: number): string => {
  const seconds = Math.round(secondsPerKilometre)
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`
}

/** "4:38 /km", to the nearest second. */
export const formatPace = (secondsPerKilometre: number): string =>
  `${formatPaceClock(secondsPerKilometre)}${PER_KILOMETRE}`

/** "07:05", on the 24-hour clock, in the phone's time zone. */
export const formatTime = (at: Date): string =>
  `${pad(at.getHours())}:${pad(at.getMinutes())}`

/** "Sun 6 Dec", for a day close enough that the year goes without saying. */
export const formatDay = (at: Date, today?: Date): string =>
  `${DAYS[at.getDay()]} ${at.getDate()} ${MONTHS[at.getMonth()]?.slice(0, 3)}${yearUnlike(at, today)}`

// " 2025" for a day in another year than `today`, so an old day is never read as this year's.
const yearUnlike = (at: Date, today: Date | undefined) =>
  today === undefined || at.getFullYear() === today.getFullYear()
    ? ''
    : ` ${at.getFullYear()}`

/** "7 December 2026", for a date that needs its year. */
export const formatDate = (at: Date): string =>
  `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`

/** "245 W", to the nearest watt. */
export const formatPower = (watts: number): string => `${Math.round(watts)} W`

/** "171 bpm", to the nearest beat. */
export const formatHeartRate = (beatsPerMinute: number): string =>
  `${Math.round(beatsPerMinute)} bpm`

/** "4:38 /km", from a speed in metres per second, as Intervals.icu keeps a threshold pace. */
export const formatPaceOfSpeed = (metresPerSecond: number): string =>
  formatPace(1000 / metresPerSecond)

/** "5:17–5:59 /km", faster first, each to the nearest second. */
export const formatPaceRange = (
  fasterSecondsPerKilometre: number,
  slowerSecondsPerKilometre: number
): string =>
  `${formatPaceClock(fasterSecondsPerKilometre)}–${formatPace(slowerSecondsPerKilometre)}`

/** "136–186 W", each to the nearest watt. */
export const formatPowerRange = (lowWatts: number, highWatts: number): string =>
  `${Math.round(lowWatts)}–${formatPower(highWatts)}`

/** "Wednesday". */
export const formatWeekday = (at: Date): string => WEEKDAYS[at.getDay()] ?? ''

/** "Wednesday 14 January", and "Wednesday 14 January 2025" in another year than `today`. */
export const formatLongDay = (at: Date, today?: Date): string =>
  `${formatWeekday(at)} ${at.getDate()} ${MONTHS[at.getMonth()]}${yearUnlike(at, today)}`

/** "Dec", a month on a chart's axis. */
export const formatMonth = (at: Date): string =>
  MONTHS[at.getMonth()]?.slice(0, 3) ?? ''

const startOfDay = (at: Date) =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate())

/** "Today", "Yesterday", the weekday within the last week, "Sun 6 Dec" before that, and "31 December 2025" in another year. */
export const formatRecentDay = (at: Date, now: Date): string => {
  const days = Math.round(
    (startOfDay(now).getTime() - startOfDay(at).getTime()) / 86_400_000
  )
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return formatWeekday(at)
  return at.getFullYear() === now.getFullYear() ? formatDay(at) : formatDate(at)
}

/** The minus sign every screen shows, U+2212, as wide as the plus so a column of numbers lines up. */
export const MINUS = '\u2212'

/** "+3", "−7" or "0"; with `decimals`, such as 1, "+0.6". */
export const formatChange = (n: number, decimals = 0): string => {
  const rounded = Number(n.toFixed(decimals))
  if (rounded === 0) return '0'
  const size = Math.abs(rounded)
  const digits = decimals === 0 ? group(size) : size.toFixed(decimals)
  return `${rounded > 0 ? '+' : MINUS}${digits}`
}

/** "2 h", "6.5 h": hours in the half-hour steps a week is planned in. */
export const formatHours = (hours: number): string =>
  `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`

// The year only when it is not the one the person is in.
const dayAndMonth = (at: Date, today: Date) =>
  `${at.getDate()} ${MONTHS[at.getMonth()]}${yearUnlike(at, today)}`

/**
 * "3 to 17 March", "28 March to 4 April" or "28 December 2026 to 4 January
 * 2027": a span of days, saying the month and year once where they repeat.
 */
export const formatDays = (from: Date, to: Date, today: Date): string => {
  const sameYear = from.getFullYear() === to.getFullYear()
  if (sameYear && from.getMonth() === to.getMonth())
    return `${from.getDate()} to ${dayAndMonth(to, today)}`
  if (sameYear && to.getFullYear() === today.getFullYear())
    return `${dayAndMonth(from, today)} to ${dayAndMonth(to, today)}`
  return `${formatDate(from)} to ${formatDate(to)}`
}

/** "3 March", or "3 March 2027" in another year than today's. */
export const formatDayOfYear = (at: Date, today: Date): string =>
  dayAndMonth(at, today)
