import type { PhoneMeasure } from '@repo/contracts'

import { addDays, dateOf, dayOf } from '@/plan/days'

/** A stretch of time a watch or app told Apple Health the Athlete was asleep. */
export interface Span {
  readonly start: Date
  readonly end: Date
  /** The app or device that recorded it, so one night is read from one of them. */
  readonly source: string
  /** Recorded by an Apple Watch, which Apple Health trusts first for sleep. */
  readonly watch: boolean
  /** Where it was recorded, when Apple Health says, such as `Europe/Amsterdam`. */
  readonly timeZone?: string
}

/** One measurement: a resting heart rate in beats per minute, or HRV as SDNN in milliseconds. */
export interface Reading {
  readonly at: Date
  readonly value: number
  readonly timeZone?: string
}

export interface HealthSamples {
  readonly asleep: readonly Span[]
  readonly restingHeartRate: readonly Reading[]
  readonly hrvSdnn: readonly Reading[]
}

/** One day's value of one measure, as `recordWellness` carries it. */
export interface Summary {
  readonly day: string
  readonly measure: PhoneMeasure
  readonly value: number
}

/** Today and the 42 days before, the days Readiness reads. */
export const HEALTH_DAYS = 43

// Sleep that ends from this hour on belongs to the next morning's night, as an evening nap before bed does.
const EVENING_HOUR = 18

// Stretches of one source closer than this are one night, with the moments awake between them.
const SAME_NIGHT_MS = 2 * 60 * 60 * 1000

// A night read on a wake the Athlete did not open the app for, ended this long ago, is over, not a pause.
const NIGHT_OVER_MS = 2 * 60 * 60 * 1000

/** Where reading starts: the evening before the first day, so its night is read whole. */
export const readFrom = (now: Date): Date => {
  const from = dateOf(addDays(dayOf(now), -HEALTH_DAYS))
  from.setHours(EVENING_HOUR)
  return from
}

const formats = new Map<string, Intl.DateTimeFormat>()

// One per zone, since making one is slow and a read files thousands of samples.
const formatIn = (timeZone: string): Intl.DateTimeFormat => {
  const known = formats.get(timeZone)
  if (known !== undefined) return known
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  })
  formats.set(timeZone, format)
  return format
}

/** The local day and hour of `at` where it was recorded, or where the phone is when Apple Health does not say. */
const localOf = (
  at: Date,
  timeZone: string | undefined
): { readonly day: string; readonly hour: number } => {
  if (timeZone !== undefined)
    try {
      const parts = Object.fromEntries(
        formatIn(timeZone)
          .formatToParts(at)
          .map(({ type, value }) => [type, value])
      )
      return {
        day: `${parts.year}-${parts.month}-${parts.day}`,
        hour: Number(parts.hour),
      }
    } catch {
      // A zone this phone does not know: where the phone is.
    }
  return { day: dayOf(at), hour: at.getHours() }
}

/** The morning a night is filed under: the local day it ends on, or the next one from the evening on. */
const morningOf = (end: Date, timeZone: string | undefined): string => {
  const { day, hour } = localOf(end, timeZone)
  return hour >= EVENING_HOUR ? addDays(day, 1) : day
}

interface Night {
  readonly spans: readonly Span[]
  readonly asleepMs: number
  readonly end: Date
  readonly watch: boolean
  readonly morning: string
}

const ms = ({ start, end }: Span) => end.getTime() - start.getTime()

const groupBy = <T>(items: readonly T[], key: (item: T) => string) => {
  const groups = new Map<string, T[]>()
  for (const item of items)
    groups.set(key(item), [...(groups.get(key(item)) ?? []), item])
  return groups
}

/** One source's stretches as nights: overlapping stretches merged, and those close together kept as one night. */
const nightsOf = (spans: readonly Span[]): Night[] => {
  // Hermes has no toSorted, so a copy is sorted in place.
  const ordered = spans.filter(({ start, end }) => end > start)
  ordered.sort((a, b) => a.start.getTime() - b.start.getTime())
  const merged = ordered.reduce<Span[]>((all, span) => {
    const last = all.at(-1)
    return last !== undefined && span.start <= last.end
      ? [
          ...all.slice(0, -1),
          { ...last, end: span.end > last.end ? span.end : last.end },
        ]
      : [...all, span]
  }, [])
  const groups = merged.reduce<Span[][]>((all, span) => {
    const last = all.at(-1)
    const previous = last?.at(-1)
    return last !== undefined &&
      previous !== undefined &&
      span.start.getTime() - previous.end.getTime() < SAME_NIGHT_MS
      ? [...all.slice(0, -1), [...last, span]]
      : [...all, [span]]
  }, [])
  return groups.flatMap((group) => {
    const last = group.at(-1)
    if (last === undefined) return []
    return [
      {
        spans: group,
        asleepMs: group.reduce((sum, span) => sum + ms(span), 0),
        end: last.end,
        watch: last.watch,
        morning: morningOf(last.end, last.timeZone),
      },
    ]
  })
}

/**
 * Each morning's night, read from one source, so one source's moments awake
 * are never filled with another's sleep: an Apple Watch first, else the
 * source that recorded the most. Only the main night counts, the longest of
 * the source's for that morning, never a nap during the day.
 */
const nightsByMorning = (asleep: readonly Span[]): Map<string, Night> => {
  const bySource = groupBy(asleep, ({ source }) => source)
  const chosen = new Map<string, Night>()
  for (const spans of bySource.values())
    for (const night of nightsOf(spans)) {
      const current = chosen.get(night.morning)
      const better =
        current === undefined ||
        (night.watch && !current.watch) ||
        (night.watch === current.watch && night.asleepMs > current.asleepMs)
      if (better) chosen.set(night.morning, night)
    }
  return chosen
}

const mean = (values: readonly number[]): number =>
  Math.round(
    (values.reduce((sum, value) => sum + value, 0) / values.length) * 10
  ) / 10

const byDay = (readings: readonly Reading[]) =>
  groupBy(readings, ({ at, timeZone }) => localOf(at, timeZone).day)

/**
 * One summary per day per measure, for today and the 42 days before, worked
 * out on the phone so no raw sample leaves it:
 *
 * - sleep, the seconds asleep of the night filed under the morning the
 *   Athlete woke on. Today's is sent only once the night is surely over: on
 *   an Update the Athlete opened the app for, or two hours after its last
 *   stretch ended, so an app that writes a night in parts never sends half;
 * - resting heart rate, the mean of the day's;
 * - HRV as SDNN, the mean of those taken asleep that night, or, for a day
 *   with no night, of the whole day once it has ended.
 *
 * Each day is the local day where the sample was recorded, so travelling
 * never moves the days already sent.
 */
export const summarise = (
  samples: HealthSamples,
  now: Date,
  { opened }: { readonly opened: boolean }
): Summary[] => {
  const today = dayOf(now)
  const first = addDays(today, -(HEALTH_DAYS - 1))
  const counted = (day: string) => day >= first && day <= today

  const nights = [
    ...nightsByMorning(samples.asleep.filter(({ end }) => end <= now)),
  ].filter(
    ([day, night]) =>
      counted(day) &&
      (day < today ||
        opened ||
        now.getTime() - night.end.getTime() >= NIGHT_OVER_MS)
  )
  const sleep = nights.map(([day, night]) => ({
    day,
    measure: 'sleep duration' as const,
    value: Math.round(night.asleepMs / 1000),
  }))

  const resting = [
    ...byDay(samples.restingHeartRate.filter(({ at }) => at <= now)),
  ]
    .filter(([day]) => counted(day))
    .map(([day, readings]) => ({
      day,
      measure: 'resting heart rate' as const,
      value: mean(readings.map(({ value }) => value)),
    }))

  const nightDays = new Set(nights.map(([day]) => day))
  const asleepHrv = nights.flatMap(([day, night]) => {
    const values = samples.hrvSdnn
      .filter(({ at }) =>
        night.spans.some(({ start, end }) => at >= start && at <= end)
      )
      .map(({ value }) => value)
    return values.length === 0 ? [] : [{ day, value: mean(values) }]
  })
  const wholeDayHrv = [...byDay(samples.hrvSdnn)]
    .filter(([day]) => counted(day) && day < today && !nightDays.has(day))
    .map(([day, readings]) => ({
      day,
      value: mean(readings.map(({ value }) => value)),
    }))
  const hrv = [...asleepHrv, ...wholeDayHrv].map(({ day, value }) => ({
    day,
    measure: 'hrv sdnn' as const,
    value,
  }))

  // Hermes has no toSorted, so a copy is sorted in place.
  const all = [...sleep, ...resting, ...hrv]
  all.sort((a, b) =>
    a.day === b.day
      ? a.measure.localeCompare(b.measure)
      : a.day < b.day
        ? -1
        : 1
  )
  return all
}
