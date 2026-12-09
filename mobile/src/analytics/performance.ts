import type { HeartRatePace, Zone } from '@repo/contracts'

import { addDays } from '@/condition/condition'
import { formatDay, formatPaceOfSpeed, formatPower } from '@/format/format'

import { rangeStart } from './hours'

export interface MeasuredActivity {
  readonly sport: string
  readonly startedAt: Date
  readonly best20MinutePower: number | null
  readonly paceByHeartRate: readonly HeartRatePace[] | null
}

export interface WeekValue {
  readonly start: Date
  readonly value: number
}

/** A measure over a range: each week's, oldest first, and what the tile says of it. */
export interface Performance {
  readonly weeks: readonly WeekValue[]
  readonly shown: string
  /** How it moved since the first week, or undefined with one week only. */
  readonly change: string | undefined
  /** The whole tile, for VoiceOver. */
  readonly spoken: string
}

// Each week pools the four up to it, so one easy ride or one hot run does not make the line jump.
const POOLED_WEEKS = 4

const BAND = 5

const weekStarts = (weeks: number, today: Date) => {
  const first = rangeStart(weeks, today)
  return Array.from({ length: weeks }, (_, index) => addDays(first, 7 * index))
}

const pooled = <T extends { readonly startedAt: Date }>(
  activities: readonly T[],
  start: Date
) => {
  const from = addDays(start, -7 * (POOLED_WEEKS - 1))
  const to = addDays(start, 7)
  return activities.filter(
    (activity) => activity.startedAt >= from && activity.startedAt < to
  )
}

const runBands = (activities: readonly MeasuredActivity[]) =>
  activities.flatMap((activity) =>
    activity.sport === 'running' ? (activity.paceByHeartRate ?? []) : []
  )

/**
 * The heart rate the pace is read at: the top of running's Zone 2, the
 * easy running most of it is, when there are runs there; otherwise the band
 * the range's runs spent most time in.
 */
export const paceHeartRate = (
  activities: readonly MeasuredActivity[],
  zones: readonly Zone[]
): number | undefined => {
  const seconds = new Map<number, number>()
  for (const band of runBands(activities))
    seconds.set(band.bpm, (seconds.get(band.bpm) ?? 0) + band.seconds)
  const top = zones[1]?.upTo
  const zoneTwo =
    top === null || top === undefined
      ? undefined
      : Math.round(top / BAND) * BAND
  if (zoneTwo !== undefined && seconds.has(zoneTwo)) return zoneTwo
  let most: number | undefined
  for (const [bpm, held] of seconds)
    if (most === undefined || held > (seconds.get(most) ?? 0)) most = bpm
  return most
}

const earliest = <T extends { readonly startedAt: Date }>(
  activities: readonly T[]
): T | undefined =>
  activities.reduce<T | undefined>(
    (first, each) =>
      first === undefined || each.startedAt < first.startedAt ? each : first,
    undefined
  )

const sinceDay = (weeks: readonly WeekValue[], today: Date) =>
  `since ${formatDay(weeks[0]?.start ?? today, today)}`

/** A run's pace at a fixed heart rate, week by week, or undefined with no runs measured at it in the range. */
export const paceAtHeartRate = (
  activities: readonly MeasuredActivity[],
  zones: readonly Zone[],
  weeks: number,
  today: Date
): (Performance & { readonly bpm: number }) | undefined => {
  const first = rangeStart(weeks, today)
  const inRange = activities.filter((activity) => activity.startedAt >= first)
  const bpm = paceHeartRate(inRange, zones)
  if (bpm === undefined) return undefined
  const measured = inRange.filter((run) =>
    run.paceByHeartRate?.some((band) => band.bpm === bpm)
  )
  const firstRun = earliest(measured)
  if (firstRun === undefined) return undefined
  const shownWeeks = weekStarts(weeks, today).flatMap((start) => {
    // Pooling reaches back before the range, so a week shows only from the range's first run on.
    if (addDays(start, 7) <= firstRun.startedAt) return []
    const bands = runBands(pooled(activities, start)).filter(
      (band) => band.bpm === bpm
    )
    const seconds = bands.reduce((sum, band) => sum + band.seconds, 0)
    if (seconds === 0) return []
    // Weighted by time, so a long run counts for more than a short one.
    const metres = bands.reduce(
      (sum, band) => sum + band.metersPerSecond * band.seconds,
      0
    )
    return [{ start, value: metres / seconds }]
  })
  const last = shownWeeks[shownWeeks.length - 1]
  const oldest = shownWeeks[0]
  if (last === undefined || oldest === undefined) return undefined
  const faster = Math.round(1000 / oldest.value - 1000 / last.value)
  // One run pooled into several weeks has not moved.
  const change =
    measured.length < 2
      ? undefined
      : faster === 0
        ? `The same ${sinceDay(shownWeeks, today)}`
        : `${Math.abs(faster)} s ${faster > 0 ? 'faster' : 'slower'} ${sinceDay(shownWeeks, today)}`
  const shown = formatPaceOfSpeed(last.value)
  return {
    bpm,
    weeks: shownWeeks,
    shown,
    change,
    spoken: `Run pace at ${bpm} beats per minute, ${shown.replace(/\s\/⁠km/, ' per kilometre')}${change === undefined ? '' : `, ${change.toLowerCase()}`}.`,
  }
}

/** A ride's best 20 minutes, the best of the four weeks up to each, or undefined with no ride measured in the range. */
export const bestPower = (
  activities: readonly MeasuredActivity[],
  weeks: number,
  today: Date
): Performance | undefined => {
  const first = rangeStart(weeks, today)
  const rides = activities.filter(
    (activity) =>
      activity.sport === 'cycling' && activity.best20MinutePower !== null
  )
  const measured = rides.filter((ride) => ride.startedAt >= first)
  const firstRide = earliest(measured)
  if (firstRide === undefined) return undefined
  const points = weekStarts(weeks, today).flatMap((start) => {
    if (addDays(start, 7) <= firstRide.startedAt) return []
    const best = Math.max(
      0,
      ...pooled(rides, start).map((ride) => ride.best20MinutePower ?? 0)
    )
    return best === 0 ? [] : [{ start, value: best }]
  })
  const last = points[points.length - 1]
  const oldest = points[0]
  if (last === undefined || oldest === undefined) return undefined
  const gained = Math.round(last.value) - Math.round(oldest.value)
  const change =
    measured.length < 2
      ? undefined
      : gained === 0
        ? `The same ${sinceDay(points, today)}`
        : `${gained > 0 ? '+' : '−'}${Math.abs(gained)} W ${sinceDay(points, today)}`
  const shown = formatPower(last.value)
  return {
    weeks: points,
    shown,
    change,
    spoken: `Best 20 minute power, ${Math.round(last.value)} watts${
      change === undefined
        ? ''
        : `, ${gained === 0 ? change.toLowerCase() : `${gained > 0 ? 'up' : 'down'} ${Math.abs(gained)} watts ${sinceDay(points, today)}`}`
    }.`,
  }
}
