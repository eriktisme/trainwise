import type { EntryMeta, Forecast, Season } from './schema'

const DAY = 86_400_000
const at = (day: string): number => Date.parse(`${day}T00:00:00Z`)

const daysBetween = (from: string, to: string): number =>
  Math.round((at(to) - at(from)) / DAY)

export const today = (): string => new Date().toISOString().slice(0, 10)

export const addDays = (day: string, days: number): string =>
  new Date(at(day) + days * DAY).toISOString().slice(0, 10)

/** 1 for the season's first week; below 1 or past the last week outside it. */
export const weekOf = (season: Pick<Season, 'starts'>, day: string): number =>
  Math.floor(daysBetween(season.starts, day) / 7) + 1

const WRITTEN: Intl.DateTimeFormatOptions = {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
}
const written = (day: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('en-GB', options).format(at(day))

export const dayMonth = (day: string): string => written(day, WRITTEN)
export const dayMonthYear = (day: string): string =>
  written(day, { ...WRITTEN, year: 'numeric' })

/** Such as "22 to 28 February", or "28 December to 3 January" across a month's end. */
export const weekDates = (monday: string): string => {
  const sunday = addDays(monday, 6)
  return monday.slice(0, 7) === sunday.slice(0, 7)
    ? `${Number(monday.slice(8))} to ${dayMonth(sunday)}`
    : `${dayMonth(monday)} to ${dayMonth(sunday)}`
}

/** How far off a race is, or nothing once it is behind. */
export const countdown = (from: string, race: string): string | undefined => {
  const days = daysBetween(from, race)
  if (days < 0) return undefined
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  return days < 14 ? `in ${days} days` : `in ${Math.round(days / 7)} weeks`
}

export interface SeasonWeek {
  readonly number: number
  readonly phase: Season['phases'][number]['name']
  readonly race: string | undefined
}

export const seasonWeeks = (season: Season): readonly SeasonWeek[] =>
  season.phases
    .flatMap(({ name, weeks }) => Array.from({ length: weeks }, () => name))
    .map((phase, index) => ({
      number: index + 1,
      phase,
      race: season.races.find(({ date }) => weekOf(season, date) === index + 1)
        ?.name,
    }))

export interface PublishedForecast {
  readonly forecast: Forecast
  readonly date: string
}

/** The last one published before the race, so a finished race keeps the Forecast it started with. */
export const lastForecast = (
  race: Pick<Season['races'][number], 'key' | 'date'>,
  entries: readonly Pick<EntryMeta, 'date' | 'forecasts'>[]
): PublishedForecast | undefined => {
  const entry = entries
    .filter(({ date, forecasts }) => date <= race.date && race.key in forecasts)
    .toSorted((a, b) => b.date.localeCompare(a.date))[0]
  const forecast = entry?.forecasts[race.key]
  return entry === undefined || forecast === undefined
    ? undefined
    : { forecast, date: entry.date }
}

/** What would make the season say something untrue, or more than it may. */
export const seasonProblems = (
  season: Season,
  entries: readonly EntryMeta[],
  now: string
): readonly string[] => {
  const weeks = seasonWeeks(season)
  const keys = new Set(season.races.map(({ key }) => key))
  return [
    ...weeks
      .filter(
        ({ phase, number }) =>
          phase === 'Time off' && addDays(season.starts, number * 7) > now
      )
      .map(
        ({ number }) => `week ${number} is time off that has not passed yet`
      ),
    ...season.races
      .filter(({ date }) => weeks[weekOf(season, date) - 1] === undefined)
      .map(({ name }) => `${name} is outside the season`),
    ...season.races
      .filter(({ date, result }) => result !== undefined && date > now)
      .map(({ name }) => `${name} has a result before it has been raced`),
    ...entries.flatMap(({ title, week, forecasts }) => [
      ...(daysBetween(season.starts, week) % 7 === 0 &&
      weeks[weekOf(season, week) - 1] !== undefined
        ? []
        : [`"${title}" is not about a week of the season, from its Monday`]),
      ...Object.keys(forecasts)
        .filter((key) => !keys.has(key))
        .map((key) => `"${title}" forecasts ${key}, which is not a race`),
    ]),
  ]
}
