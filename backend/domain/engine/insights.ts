import { conditionOn, type LoadedDay } from './condition'
import {
  type Day,
  dayNumber,
  dayOf,
  mondayOf,
  WEEKDAYS,
  weekdayIndex,
} from './days'
import type { ResultRange, TargetForecast } from './forecast'
import type { Judgement } from './readiness'
import { type LikelyThreshold, rounded } from './thresholds'

/*
 * What TrainWise notices that the Athlete should know, each kind by its own
 * rule. Every number is our documented default, kept here rather than in
 * rules.ts, since none changes a plan.
 */

export type InsightKind =
  | 'fatigue-rising'
  | 'threshold-moved'
  | 'forecast-drifting'
  | 'missed-workouts-pattern'
  | 'low-readiness-mornings'

export type InsightCode =
  | 'fatigue-rose-weekly'
  | 'threshold-likely-moved'
  | 'forecast-slower'
  | 'weekday-missed'
  | 'low-mornings-in-a-row'

export interface InsightReason {
  readonly code: InsightCode
  readonly params: Readonly<Record<string, string | number>>
}

/** One thing noticed today: `subject` tells it apart from another of its kind, so the same thing is kept as one. */
export interface Noticed {
  readonly kind: InsightKind
  readonly subject: string
  readonly reason: InsightReason
}

export interface InsightInput {
  /** The Athlete's today. */
  readonly today: Day
  /** Each Activity's Training Load on the day it started, from at least CONDITION_DAYS before today. */
  readonly loads: readonly LoadedDay[]
  /** Each stored morning's Readiness judgement of the last READINESS_DAYS days, today included; a day not judged is left out. */
  readonly readiness: readonly {
    readonly day: Day
    readonly judgement: Judgement | null
  }[]
  /** The days of the Missed Workouts of the MISSED_DAYS days before today. */
  readonly missed: readonly Day[]
  /** Each Goal Event ahead's latest Forecast and its weekly history, oldest first. */
  readonly forecasts: readonly {
    readonly goalEventId: string
    readonly targets: readonly TargetForecast[]
    readonly onTheDay: ResultRange | null
    readonly history: readonly {
      readonly weekOf: Day
      readonly onTheDay: ResultRange | null
    }[]
  }[]
  /** The Thresholds TrainWise proposes now, as Threshold Proposals offer them. */
  readonly thresholds: readonly LikelyThreshold[]
}

// The plan lightens every 4th Week, so Fatigue rising at the end of 4 Weeks in a row rose through a Week planned lighter.
export const FATIGUE_WEEKS = 4
// And by a tenth in all, so a steady athlete's week-to-week noise is not news.
export const FATIGUE_RISE = 1.1

// One low morning in ten comes by chance; three in a row rarely do.
export const LOW_MORNINGS = 3
export const READINESS_DAYS = 14
const LOW: ReadonlySet<Judgement> = new Set(['go-easier', 'easy-only'])

// Four Weeks, so each weekday has come round four times.
export const MISSED_DAYS = 28
export const MISSED_ON_WEEKDAY = 3

// Four weeks back, a block of training: long enough for Fitness to move, short enough to still be this season.
export const FORECAST_WEEKS_BACK = 4
// 2%, the Forecast's own narrowest half-width, so a move inside its range's noise is not news.
export const FORECAST_SLOWER = 1.02

const fatigueRising = ({ today, loads }: InsightInput): Noticed[] => {
  if (loads.length === 0) return []
  // The last Week the Athlete finished, so a Week under way never counts.
  const lastSunday = mondayOf(dayNumber(today)) - 1
  const sundays = Array.from({ length: FATIGUE_WEEKS + 1 }, (_, i) =>
    dayOf(lastSunday - 7 * (FATIGUE_WEEKS - i))
  )
  const fatigue = sundays.map((day) => conditionOn(loads, day)?.fatigue ?? 0)
  const first = fatigue[0] ?? 0
  const last = fatigue.at(-1) ?? 0
  const rose = fatigue.every(
    (each, i) => i === 0 || each > (fatigue[i - 1] ?? 0)
  )
  if (first <= 0 || !rose || last < first * FATIGUE_RISE) return []
  return [
    {
      kind: 'fatigue-rising',
      subject: 'fatigue',
      reason: {
        code: 'fatigue-rose-weekly',
        params: {
          weeks: FATIGUE_WEEKS,
          from: first,
          to: last,
          through: sundays.at(-1) ?? today,
        },
      },
    },
  ]
}

const thresholdMoved = ({ thresholds }: InsightInput): Noticed[] =>
  thresholds.map((likely) => ({
    kind: 'threshold-moved',
    subject: `${likely.sport}:${likely.measure}`,
    reason: {
      code: 'threshold-likely-moved',
      params: {
        sport: likely.sport,
        measure: likely.measure,
        current: rounded(likely.measure, likely.current),
        likely: rounded(likely.measure, likely.likely),
        confidence: likely.confidence,
        days: likely.evidence.length,
      },
    },
  }))

const forecastDrifting = ({ today, forecasts }: InsightInput): Noticed[] => {
  const latestBack = dayOf(mondayOf(dayNumber(today)) - 7 * FORECAST_WEEKS_BACK)
  return forecasts.flatMap(({ goalEventId, targets, onTheDay, history }) => {
    const was = history.findLast(
      ({ weekOf, onTheDay: then }) => weekOf <= latestBack && then !== null
    )
    if (onTheDay === null || was === undefined || was.onTheDay === null)
      return []
    const likely = onTheDay.likelySeconds
    const before = was.onTheDay.likelySeconds
    if (likely < before * FORECAST_SLOWER) return []
    // The easiest time Target it now misses, minimum before stretch.
    const missed = targets
      .toSorted((a, b) =>
        a.which === 'minimum' ? -1 : b.which === 'minimum' ? 1 : 0
      )
      .find(({ target }) => target.kind === 'time' && target.seconds < likely)
    if (missed?.target.kind !== 'time') return []
    return [
      {
        kind: 'forecast-drifting',
        subject: goalEventId,
        reason: {
          code: 'forecast-slower',
          params: {
            goalEvent: goalEventId,
            which: missed.which,
            targetSeconds: missed.target.seconds,
            likelySeconds: Math.round(likely),
            wasSeconds: Math.round(before),
            weekOf: was.weekOf,
          },
        },
      },
    ]
  })
}

const missedPattern = ({ today, missed }: InsightInput): Noticed[] => {
  const end = dayNumber(today)
  const days = missed
    .map(dayNumber)
    .filter((n) => end - MISSED_DAYS <= n && n < end)
  const counts = WEEKDAYS.map(
    (_, i) => days.filter((n) => weekdayIndex(n) === i).length
  )
  // On at least half of all missed, so weeks missed whole are not a weekday's pattern.
  return WEEKDAYS.flatMap((weekday, i) => {
    const count = counts[i] ?? 0
    return count >= MISSED_ON_WEEKDAY && count * 2 >= days.length
      ? [
          {
            kind: 'missed-workouts-pattern' as const,
            subject: weekday,
            reason: {
              code: 'weekday-missed' as const,
              params: {
                weekday,
                missed: count,
                allMissed: days.length,
                days: MISSED_DAYS,
              },
            },
          },
        ]
      : []
  })
}

const lowMornings = ({ today, readiness }: InsightInput): Noticed[] => {
  const judged = new Map(
    readiness.map(({ day, judgement }) => [day, judgement])
  )
  // Before this morning is judged, the run up to yesterday still stands.
  let n = dayNumber(today) - (judged.has(today) ? 0 : 1)
  const run: Judgement[] = []
  for (;;) {
    const judgement = judged.get(dayOf(n))
    if (judgement === undefined || judgement === null || !LOW.has(judgement))
      break
    run.push(judgement)
    n -= 1
  }
  if (run.length < LOW_MORNINGS) return []
  return [
    {
      kind: 'low-readiness-mornings',
      subject: 'readiness',
      reason: {
        code: 'low-mornings-in-a-row',
        params: {
          days: run.length,
          since: dayOf(n + 1),
          easyOnly: run.filter((each) => each === 'easy-only').length,
        },
      },
    },
  ]
}

/**
 * Everything TrainWise notices today that the Athlete should know, each
 * kind by its own rule, in a fixed order, so the same input always gives
 * the same Insights. It remembers nothing: the coaching context keeps each
 * one, raised once, until it is no longer noticed.
 */
export const noticeInsights = (input: InsightInput): Noticed[] => [
  ...fatigueRising(input),
  ...thresholdMoved(input),
  ...forecastDrifting(input),
  ...missedPattern(input),
  ...lowMornings(input),
]
