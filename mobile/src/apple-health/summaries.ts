import type { PhoneMeasure } from '@repo/contracts'

import { addDays, dateOf, dayOf } from '@/plan/days'

/** A stretch of time Apple Health says the Athlete was asleep, from any source. */
export interface Span {
  readonly start: Date
  readonly end: Date
}

/** One measurement: a resting heart rate in beats per minute, or HRV as SDNN in milliseconds. */
export interface Reading {
  readonly at: Date
  readonly value: number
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

/** Where reading starts: the evening before the first day, so its night is read whole. */
export const readFrom = (now: Date): Date => {
  const from = dateOf(addDays(dayOf(now), -HEALTH_DAYS))
  from.setHours(EVENING_HOUR)
  return from
}

/** The morning a stretch of sleep is filed under: the local day it ends on, or the next one from the evening on. */
const nightOf = (end: Date): string =>
  end.getHours() >= EVENING_HOUR ? addDays(dayOf(end), 1) : dayOf(end)

// A watch and a phone can both record the same night, so overlapping stretches count once.
const merged = (spans: readonly Span[]): Span[] =>
  spans
    .filter(({ start, end }) => end > start)
    .toSorted((a, b) => a.start.getTime() - b.start.getTime())
    .reduce<Span[]>((all, span) => {
      const last = all.at(-1)
      if (last === undefined || span.start > last.end) return [...all, span]
      all[all.length - 1] = {
        start: last.start,
        end: span.end > last.end ? span.end : last.end,
      }
      return all
    }, [])

const mean = (values: readonly number[]): number =>
  Math.round(
    (values.reduce((sum, value) => sum + value, 0) / values.length) * 10
  ) / 10

const push = <T>(map: Map<string, T[]>, key: string, value: T) =>
  map.set(key, [...(map.get(key) ?? []), value])

/**
 * One summary per day per measure, for today and the 42 days before, worked
 * out on the phone so no raw sample leaves it:
 *
 * - sleep, the seconds asleep filed under the morning the Athlete woke;
 *   Apple Health holds a stretch of sleep only once it has ended, and
 *   tonight's is filed under tomorrow, so a night is never sent half-slept;
 * - resting heart rate, the mean of the day's;
 * - HRV as SDNN, the mean of those taken asleep that night, or, for a day
 *   with no night, of the whole day once it has ended.
 */
export const summarise = (samples: HealthSamples, now: Date): Summary[] => {
  const today = dayOf(now)
  const first = addDays(today, -(HEALTH_DAYS - 1))
  const counted = (day: string) => day >= first && day <= today

  const nights = new Map<string, Span[]>()
  for (const span of merged(samples.asleep))
    if (span.end <= now) push(nights, nightOf(span.end), span)
  const sleep = [...nights]
    .filter(([day]) => counted(day))
    .map(([day, spans]) => ({
      day,
      measure: 'sleep duration' as const,
      value: Math.round(
        spans.reduce(
          (sum, { start, end }) => sum + (end.getTime() - start.getTime()),
          0
        ) / 1000
      ),
    }))

  const restingByDay = new Map<string, number[]>()
  for (const { at, value } of samples.restingHeartRate)
    if (at <= now) push(restingByDay, dayOf(at), value)
  const resting = [...restingByDay]
    .filter(([day]) => counted(day))
    .map(([day, values]) => ({
      day,
      measure: 'resting heart rate' as const,
      value: mean(values),
    }))

  const asleepByDay = new Map<string, number[]>()
  const wholeDay = new Map<string, number[]>()
  for (const { at, value } of samples.hrvSdnn) {
    if (at > now) continue
    const night = [...nights].find(([, spans]) =>
      spans.some(({ start, end }) => at >= start && at <= end)
    )
    if (night === undefined) push(wholeDay, dayOf(at), value)
    else push(asleepByDay, night[0], value)
  }
  const hrv = [
    ...[...asleepByDay].filter(([day]) => counted(day)),
    ...[...wholeDay].filter(
      ([day]) => counted(day) && day < today && !asleepByDay.has(day)
    ),
  ].map(([day, values]) => ({
    day,
    measure: 'hrv sdnn' as const,
    value: mean(values),
  }))

  return [...sleep, ...resting, ...hrv].toSorted((a, b) =>
    a.day === b.day
      ? a.measure.localeCompare(b.measure)
      : a.day < b.day
        ? -1
        : 1
  )
}
