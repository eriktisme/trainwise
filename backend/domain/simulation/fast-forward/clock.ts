const DAY_MS = 24 * 60 * 60 * 1000

// One formatter per zone, since making one is slow next to a season's thousands of reads.
const formatters = new Map<string, Intl.DateTimeFormat>()

const formatterOf = (timeZone: string): Intl.DateTimeFormat => {
  const known = formatters.get(timeZone)
  if (known !== undefined) return known
  const made = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  formatters.set(timeZone, made)
  return made
}

/** How far the zone's clocks are ahead of UTC at `at`, in milliseconds. */
const offsetAt = (at: number, timeZone: string): number => {
  const parts = formatterOf(timeZone).formatToParts(new Date(at))
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((each) => each.type === type)?.value ?? 0)
  const asUtc = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second')
  )
  return asUtc - Math.floor(at / 1000) * 1000
}

/**
 * The moment the zone's clocks read `minutes` after midnight on `day`. Twice,
 * so a day the clocks change on lands on the right side of the change.
 */
export const momentAt = (
  day: string,
  minutes: number,
  timeZone: string
): Date => {
  const wall = Date.parse(`${day}T00:00:00Z`) + minutes * 60 * 1000
  const first = wall - offsetAt(wall, timeZone)
  return new Date(wall - offsetAt(first, timeZone))
}

/** The zone's wall clock at `at`, as milliseconds read as if it were UTC, so a local day starts at a UTC midnight. */
export const wallClockOf = (at: Date, timeZone: string): number =>
  at.getTime() + offsetAt(at.getTime(), timeZone)

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

/** The Monday of the week holding `day`. */
export const mondayOf = (day: string): string =>
  addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export const weekdayOf = (day: string): string =>
  WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? ''
