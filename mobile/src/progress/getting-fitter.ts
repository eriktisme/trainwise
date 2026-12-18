import type {
  ForecastWeek,
  HeartRatePace,
  ResultRange,
  ThresholdSport,
  Zone,
} from '@repo/contracts'

import { paceHeartRate } from '@/analytics/performance'
import { historyWeeks } from '@/forecast/describe'
import {
  clockFor,
  formatDuration,
  formatPace,
  formatPower,
  formatRaceTime,
} from '@/format/format'

/*
 * Getting fitter: how the athlete's Threshold, their next Goal Event's
 * Forecast and their easy pace at one heart rate moved over the season, a
 * point a month. A sign with under two months of it stays hidden, and one
 * that got worse is told plainly, never in red.
 */

// TrainWise has no season of its own: a Season Plan starts again with each Version, so the season is the last twelve months.
const SEASON_MONTHS = 12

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

/** "2026-12", a month as the signs count them. */
type Month = string

const monthOfDate = (at: Date): Month =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`

/** "October", from a month. */
export const monthName = (month: Month): string =>
  MONTHS[Number(month.slice(5, 7)) - 1] ?? ''

/** The season's months, oldest first, ending with today's. */
export const seasonMonths = (today: string): Month[] => {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7)) - 1
  return Array.from({ length: SEASON_MONTHS }, (_, index) =>
    monthOfDate(new Date(year, month - (SEASON_MONTHS - 1) + index, 1))
  )
}

export interface SignPoint {
  readonly month: Month
  readonly value: number
}

/** One sign that the athlete got fitter, as its chart and words show it. */
export interface Sign {
  readonly key: 'threshold' | 'forecast' | 'easy-pace'
  readonly title: string
  /** From the season's first month to now, such as "4:38 → 4:32 /km". */
  readonly change: string
  /** Green only when it got better; the same or worse is told plainly. */
  readonly improved: boolean
  readonly caption: string
  /** A point a month, oldest first. */
  readonly points: readonly SignPoint[]
  /** Which way is better, drawn at the top: a lower time or pace, a higher power. */
  readonly better: 'lower' | 'higher'
  /** The Goal Event's aim, from the stretch Target or the chart's edge to the minimum Target. */
  readonly aim?: { readonly best: number | undefined; readonly edge: number }
  /** Whether the latest point is inside the aim. */
  readonly inAim?: boolean
  /** A value in words, for the table and VoiceOver. */
  readonly format: (value: number) => string
}

const times = (n: number) =>
  n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`

const shownSign = (points: readonly SignPoint[]) => points.length >= 2

const ends = (points: readonly SignPoint[]) => {
  const first = points[0]
  const last = points.at(-1)
  return first === undefined || last === undefined ? undefined : { first, last }
}

// "4:38 → 4:32 /km", the unit said once at the end; one value when it never moved.
const paceChange = (from: number, to: number) =>
  from === to
    ? formatPace(to)
    : `${formatPace(from).split('\u00a0')[0]} → ${formatPace(to)}`

/** A Threshold change, as the phone keeps them. */
export interface ThresholdStep {
  readonly sport: ThresholdSport
  readonly measure: string
  readonly value: number
  readonly setAt: Date
}

/** A Threshold the athlete approved on this phone, the only place their approval is kept once answered. */
export interface Approval {
  readonly sport: ThresholdSport
  readonly measure: string
  readonly proposed: number
  readonly approvedAt: Date
}

const MEASURE_OF: Record<ThresholdSport, 'pace' | 'power'> = {
  running: 'pace',
  cycling: 'power',
}

// Pace kept in seconds a kilometre, so it reads and compares as shown.
const shownValue = (measure: 'pace' | 'power', value: number) =>
  measure === 'pace' ? Math.round(1000 / value) : Math.round(value)

/** The Threshold in force at the end of each season month, from the first month it is known. */
const thresholdPoints = (
  steps: readonly ThresholdStep[],
  months: readonly Month[]
): SignPoint[] =>
  months.flatMap((month) => {
    const held = steps.filter((step) => monthOfDate(step.setAt) <= month).at(-1)
    return held === undefined ? [] : [{ month, value: held.value }]
  })

/**
 * The Threshold sign, a run's threshold pace or, for a cyclist, threshold
 * power: how often it moved after the season's first month, and how many of
 * those moves the athlete approved here.
 */
export const thresholdSign = ({
  sport,
  history,
  approvals,
  today,
}: {
  readonly sport: ThresholdSport
  readonly history: readonly ThresholdStep[]
  readonly approvals: readonly Approval[]
  readonly today: string
}): Sign | undefined => {
  const measure = MEASURE_OF[sport]
  const steps = history
    .filter((step) => step.sport === sport && step.measure === measure)
    .map((step) => ({ ...step, value: shownValue(measure, step.value) }))
  const points = thresholdPoints(steps, seasonMonths(today))
  const both = ends(points)
  if (both === undefined || !shownSign(points)) return undefined
  const { first, last } = both
  // A change too small to show, such as a pace a fraction of a second faster, is no move.
  const moves = steps.filter(
    (step, index) =>
      monthOfDate(step.setAt) > first.month &&
      monthOfDate(step.setAt) <= last.month &&
      step.value !== steps[index - 1]?.value
  )
  // Each approval accounts for one move only, the first made at or after it to the value it proposed.
  const unused = approvals.filter(
    (each) => each.sport === sport && each.measure === measure
  )
  let approved = 0
  for (const step of moves) {
    const at = unused.findIndex(
      (each) =>
        shownValue(measure, each.proposed) === step.value &&
        step.setAt >= each.approvedAt
    )
    if (at === -1) continue
    approved += 1
    unused.splice(at, 1)
  }
  const better = measure === 'pace' ? 'lower' : 'higher'
  const gained =
    better === 'lower' ? first.value - last.value : last.value - first.value
  const by =
    approved === 0
      ? ''
      : approved === moves.length
        ? `, ${moves.length === 1 ? '' : moves.length === 2 ? 'both ' : 'all '}approved by you`
        : `, ${approved} approved by you`
  const caption =
    gained < 0
      ? `${measure === 'pace' ? 'Slower' : 'Lower'} than in ${monthName(first.month)}`
      : moves.length === 0
        ? `Unchanged since ${monthName(first.month)}`
        : `Moved ${times(moves.length)}${by}`
  const format =
    measure === 'pace'
      ? (value: number) => formatPace(value)
      : (value: number) => formatPower(value)
  return {
    key: 'threshold',
    title: measure === 'pace' ? 'Threshold pace' : 'Threshold power',
    change:
      measure === 'pace'
        ? paceChange(first.value, last.value)
        : first.value === last.value
          ? formatPower(last.value)
          : `${Math.round(first.value)} → ${formatPower(last.value)}`,
    improved: gained > 0,
    caption,
    points,
    better,
    format,
  }
}

/** The next Goal Event, as much of it as its Forecast sign needs. */
export interface ForecastGoalEvent {
  readonly name: string
  readonly minimumTargetSeconds: number | null
  readonly stretchTargetSeconds: number | null
}

const lastWeekOfEachMonth = (
  history: readonly ForecastWeek[],
  months: readonly Month[]
) =>
  months.flatMap((month) => {
    const week = historyWeeks(history)
      // By the day it was worked out, as the headline reads it, so a week starting in the month before still counts for this one.
      .filter(({ day }) => day.slice(0, 7) === month)
      .at(-1)
    return week === undefined ? [] : [{ month, range: week.onTheDay }]
  })

// A move counts only when each likely time falls outside the other's range, as the engine judges a Phase.
const moved = (from: ResultRange, to: ResultRange) =>
  to.likelySeconds < from.fastestSeconds &&
  from.likelySeconds > to.slowestSeconds
    ? 'improved'
    : to.likelySeconds > from.slowestSeconds &&
        from.likelySeconds < to.fastestSeconds
      ? 'slipped'
      : 'held'

/** The aim's slow edge, the minimum Target, or the stretch Target when only that is a time. */
const aimOf = (event: ForecastGoalEvent) => {
  const edge = event.minimumTargetSeconds ?? event.stretchTargetSeconds
  if (edge === null) return undefined
  return {
    edge,
    best:
      event.minimumTargetSeconds === null
        ? undefined
        : (event.stretchTargetSeconds ?? undefined),
  }
}

/** The month the likely time last came inside the aim and stayed there, or undefined when it is outside now. */
const insideSince = (points: readonly SignPoint[], edge: number) => {
  let since: Month | undefined
  for (const point of points)
    since = point.value <= edge ? (since ?? point.month) : undefined
  return since
}

/** The Forecast sign: the next Goal Event's likely time on the day, at the end of each month, against its aim. */
export const forecastSign = ({
  event,
  history,
  today,
}: {
  readonly event: ForecastGoalEvent
  readonly history: readonly ForecastWeek[]
  readonly today: string
}): Sign | undefined => {
  const monthly = lastWeekOfEachMonth(history, seasonMonths(today))
  const firstRange = monthly[0]?.range
  const lastRange = monthly.at(-1)?.range
  const points = monthly.map(({ month, range }) => ({
    month,
    value: range.likelySeconds,
  }))
  const both = ends(points)
  if (
    both === undefined ||
    firstRange === undefined ||
    lastRange === undefined ||
    !shownSign(points)
  )
    return undefined
  const { first, last } = both
  const clock = clockFor(points.map(({ value }) => value))
  const move = moved(firstRange, lastRange)
  const aim = aimOf(event)
  const since = aim === undefined ? undefined : insideSince(points, aim.edge)
  const caption =
    since !== undefined
      ? `Inside your aim since ${monthName(since)}`
      : move === 'improved'
        ? `${formatDuration(first.value - last.value)} faster since ${monthName(first.month)}`
        : move === 'slipped'
          ? `Slower than in ${monthName(first.month)}`
          : `Held since ${monthName(first.month)}`
  return {
    key: 'forecast',
    title: `Forecast, ${event.name}`,
    change: `${formatRaceTime(first.value, clock)} → ${formatRaceTime(last.value, clock)}`,
    improved: move === 'improved',
    caption,
    points,
    better: 'lower',
    aim,
    inAim: aim !== undefined && last.value <= aim.edge,
    format: (value) => `about ${formatRaceTime(value, clock)}`,
  }
}

/** A run as the easy pace sign reads it. */
export interface MeasuredRun {
  readonly sport: string
  readonly startedAt: Date
  readonly averageHeartRate: number | null
  readonly workoutId: string | null
  readonly paceByHeartRate: readonly HeartRatePace[] | null
}

const EASY_KINDS = new Set(['easy', 'long'])

// Seconds a kilometre.
const EASY_NOISE = 3

// Reasoning, not measured: under 20 minutes at the heart rate in a month, one run's warm-up or a hill decides its pace.
const LEAST_SECONDS_A_MONTH = 20 * 60

/**
 * An easy run: one matched to an easy or long Workout, or, matched to none,
 * one whose average heart rate stayed within Zone 2. One matched to a
 * Workout the phone no longer holds, of an older Version, is left out, as
 * an interval session's jog recoveries can keep its average that low.
 */
export const isEasyRun = (
  run: MeasuredRun,
  kinds: ReadonlyMap<string, string>,
  zones: readonly Zone[]
): boolean => {
  if (run.sport !== 'running' || run.paceByHeartRate === null) return false
  if (run.workoutId !== null) {
    const kind = kinds.get(run.workoutId)
    return kind !== undefined && EASY_KINDS.has(kind)
  }
  const top = zones[1]?.upTo
  return (
    top !== null &&
    top !== undefined &&
    run.averageHeartRate !== null &&
    run.averageHeartRate <= top
  )
}

/**
 * The easy pace sign: easy runs' pace at one heart rate, the top of
 * running's Zone 2 as the Pace and power tile reads it, each month weighted
 * by time. None for a cyclist yet, as rides carry no power at a heart rate.
 */
export const easyPaceSign = ({
  runs,
  kinds,
  zones,
  today,
}: {
  readonly runs: readonly MeasuredRun[]
  readonly kinds: ReadonlyMap<string, string>
  readonly zones: readonly Zone[]
  readonly today: string
}): Sign | undefined => {
  const months = seasonMonths(today)
  const easy = runs.filter(
    (run) =>
      isEasyRun(run, kinds, zones) &&
      monthOfDate(run.startedAt) >= (months[0] ?? '')
  )
  const bpm = paceHeartRate(
    easy.map((run) => ({ ...run, best20MinutePower: null })),
    zones
  )
  if (bpm === undefined) return undefined
  const points = months.flatMap((month) => {
    const bands = easy
      .filter((run) => monthOfDate(run.startedAt) === month)
      .flatMap((run) => run.paceByHeartRate ?? [])
      .filter((band) => band.bpm === bpm)
    const seconds = bands.reduce((sum, band) => sum + band.seconds, 0)
    if (seconds < LEAST_SECONDS_A_MONTH) return []
    const metres = bands.reduce(
      (sum, band) => sum + band.metersPerSecond * band.seconds,
      0
    )
    // Kept in seconds a kilometre, so it reads and compares as shown.
    return [{ month, value: Math.round((1000 * seconds) / metres) }]
  })
  const both = ends(points)
  if (both === undefined || !shownSign(points)) return undefined
  const { first, last } = both
  // Reasoning, not measured: a month's easy runs wander a few seconds a kilometre with heat and terrain, so a smaller move is not called one.
  const faster =
    Math.abs(first.value - last.value) < EASY_NOISE
      ? 0
      : first.value - last.value
  return {
    key: 'easy-pace',
    title: `Easy pace at ${bpm} bpm`,
    change: paceChange(first.value, last.value),
    improved: faster > 0,
    caption:
      faster > 0
        ? 'Same heart rate, faster: your aerobic base is growing'
        : faster < 0
          ? `Slower than in ${monthName(first.month)}`
          : `About the same as in ${monthName(first.month)}`,
    points,
    better: 'lower',
    format: (value) => formatPace(value),
  }
}

/** The Sport the signs follow: the next Goal Event's, or running unless only cycling has a Threshold history. */
export const signSport = (
  next: { readonly sport: ThresholdSport } | undefined,
  history: readonly ThresholdStep[]
): ThresholdSport =>
  next?.sport ??
  (history.some((step) => step.sport === 'running') ||
  !history.some((step) => step.sport === 'cycling')
    ? 'running'
    : 'cycling')

/** The Getting fitter row's line: the Forecast's when it shows, else the Threshold's, else the easy pace's. */
export const gettingFitterLine = (
  signs: readonly Sign[]
): string | undefined => {
  const forecast = signs.find(({ key }) => key === 'forecast')
  const last = forecast?.points.at(-1)
  if (forecast !== undefined && last !== undefined)
    return `Forecast ${forecast.format(last.value)}${forecast.inAim === true ? ', inside your aim' : ''}`
  const other = signs[0]
  const now = other?.points.at(-1)
  if (other === undefined || now === undefined) return undefined
  return `${other.title} ${other.format(now.value)}`
}

/** The month's Threshold fact for the headline, such as "Threshold pace to 4:32 /km", when it got better since the month began. */
export const thresholdFact = (
  sport: ThresholdSport,
  history: readonly ThresholdStep[],
  today: string
): string | undefined => {
  const measure = MEASURE_OF[sport]
  const steps = history.filter(
    (step) => step.sport === sport && step.measure === measure
  )
  const month = today.slice(0, 7)
  const before = steps.filter((step) => monthOfDate(step.setAt) < month).at(-1)
  const now = steps.at(-1)
  if (before === undefined || now === undefined) return undefined
  const from = shownValue(measure, before.value)
  const to = shownValue(measure, now.value)
  if (measure === 'pace')
    return to < from ? `Threshold pace to ${formatPace(to)}` : undefined
  return to > from ? `Threshold power to ${formatPower(to)}` : undefined
}

const monthIndex = (month: Month) =>
  Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1

/** A sign's chart: each month placed by its date, so a month with no value leaves a gap, the months at each end, the whole line for VoiceOver and the table's rows, newest first. */
export const signChart = (sign: Sign) => {
  const first = sign.points[0]
  const last = sign.points.at(-1)
  const span =
    first === undefined || last === undefined
      ? 1
      : Math.max(monthIndex(last.month) - monthIndex(first.month), 1)
  const start = first === undefined ? 0 : monthIndex(first.month)
  const said = sign.points.map(
    ({ month, value }) => `${monthName(month)} ${sign.format(value)}`
  )
  return {
    points: sign.points.map(({ month, value }) => ({
      at: (monthIndex(month) - start) / span,
      value,
      readout: `${monthName(month)}: ${sign.format(value)}`,
    })),
    from: monthName(first?.month ?? '').slice(0, 3),
    to: monthName(last?.month ?? '').slice(0, 3),
    label: `${sign.title}, month by month: ${said.join(', ')}.`,
    // Read from the end rather than reversed, as the rest of the app does for Hermes.
    rows: sign.points.flatMap((_, index) => {
      const point = sign.points[sign.points.length - 1 - index]
      return point === undefined
        ? []
        : [
            {
              label: monthName(point.month),
              values: [sign.format(point.value)],
            },
          ]
    }),
  }
}
