import { addDays, startOfDay } from '@/condition/condition'
import { formatDay, formatDuration } from '@/format/format'
import { type Sport, sportLabel } from '@/ui/sport'

/** The time ranges Analytics offers, each a whole number of weeks ending with this one. */
export const RANGES = ['6 weeks', '3 months', '1 year'] as const

export type Range = (typeof RANGES)[number]

export const RANGE_WEEKS: Readonly<Record<Range, number>> = {
  '6 weeks': 6,
  '3 months': 13,
  '1 year': 52,
}

/** The Monday a week starts on, at midnight in the phone's time zone. */
export const mondayOf = (at: Date): Date => {
  const day = startOfDay(at)
  return addDays(day, -((day.getDay() + 6) % 7))
}

/** The Monday `weeks` weeks back, counting this week as the last. */
export const rangeStart = (weeks: number, today: Date): Date =>
  addDays(mondayOf(today), -7 * (weeks - 1))

/** The Sports in the order they stack, bottom first, and are listed. */
export const SPORTS: readonly Sport[] = [
  'running',
  'cycling',
  'strength',
  'mobility',
]

export interface TimedActivity {
  readonly sport: Sport
  readonly startedAt: Date
  readonly durationSeconds: number
}

export interface WeekHours {
  readonly start: Date
  readonly seconds: Readonly<Record<Sport, number>>
  readonly total: number
}

const none = (): Record<Sport, number> => ({
  running: 0,
  cycling: 0,
  strength: 0,
  mobility: 0,
})

/** Time trained in each of the last `weeks` weeks, by Sport, oldest first, this week last. */
export const weeklyHours = (
  activities: readonly TimedActivity[],
  weeks: number,
  today: Date
): readonly WeekHours[] => {
  const starts = Array.from({ length: weeks }, (_, index) =>
    addDays(rangeStart(weeks, today), 7 * index)
  )
  const seconds = starts.map(none)
  for (const activity of activities) {
    const index = starts.findIndex(
      (start, at) =>
        activity.startedAt >= start &&
        activity.startedAt < (starts[at + 1] ?? addDays(start, 7))
    )
    const week = seconds[index]
    if (week !== undefined) week[activity.sport] += activity.durationSeconds
  }
  return starts.map((start, index) => {
    const week = seconds[index] ?? none()
    return {
      start,
      seconds: week,
      total: SPORTS.reduce((sum, sport) => sum + week[sport], 0),
    }
  })
}

const averageOf = (
  weeks: readonly WeekHours[],
  pick: (week: WeekHours) => number
) =>
  weeks.reduce((sum, week) => sum + pick(week), 0) / Math.max(weeks.length, 1)

/** Each Sport trained in these weeks, in `SPORTS`' order, with its average a week. */
const sportAverages = (weeks: readonly WeekHours[]) =>
  SPORTS.map((sport) => ({
    sport,
    seconds: averageOf(weeks, (week) => week.seconds[sport]),
  })).filter(({ seconds }) => seconds > 0)

// Hermes has no toSorted, so the most is found without sorting.
const mostOf = (sports: ReturnType<typeof sportAverages>) =>
  sports.reduce<(typeof sports)[number] | undefined>(
    (most, each) =>
      most === undefined || each.seconds > most.seconds ? each : most,
    undefined
  )

/** The sentence above the hours chart. */
export const describeHours = (weeks: readonly WeekHours[]): string => {
  const most = mostOf(sportAverages(weeks))
  if (most === undefined) return `No training in these ${weeks.length} weeks.`
  return `An average of ${formatDuration(averageOf(weeks, (week) => week.total))} a week over ${weeks.length} weeks, most of it ${sportLabel[most.sport]} at ${formatDuration(most.seconds)}.`
}

/** The hours chart's one line for VoiceOver. */
export const hoursChartLabel = (weeks: readonly WeekHours[]): string => {
  const sports = sportAverages(weeks)
  if (sports.length === 0)
    return `Chart of hours each week by Sport, with no training in these ${weeks.length} weeks.`
  return `Chart of hours each week by Sport over ${weeks.length} weeks. A week on average: ${sports
    .map(
      ({ sport, seconds }) => `${sportLabel[sport]} ${formatDuration(seconds)}`
    )
    .join(', ')}.`
}

export interface HoursRow {
  readonly week: string
  readonly sports: readonly string[]
  readonly total: string
}

/** The chart as a table: one row a week, newest first, a column for each of `sports`. */
export const hoursRows = (
  weeks: readonly WeekHours[],
  sports: readonly Sport[] = SPORTS
): readonly HoursRow[] =>
  // Newest first, read from the end, as Hermes has no toReversed.
  weeks.map((_, index) => {
    const week = weeks[weeks.length - 1 - index] ?? _
    return {
      week: formatDay(week.start),
      sports: sports.map((sport) => formatDuration(week.seconds[sport])),
      total: formatDuration(week.total),
    }
  })
