import { z } from 'zod'

import { Target } from './goal-events'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** The most weeks of history a Forecast carries: two years, the furthest ahead a Goal Event may be. */
export const MOST_FORECAST_WEEKS = 104

/** A likely result in seconds, never one number: the likely middle and how far either way it may fall. */
export const ResultRange = z.object({
  fastestSeconds: z.int().positive(),
  likelySeconds: z.int().positive(),
  slowestSeconds: z.int().positive(),
})

export type ResultRange = z.infer<typeof ResultRange>

/** Why, as a stable code, such as `few-recent-efforts`, and its numbers; the phone words it and skips one it has no words for. */
export const ForecastReason = z.object({
  code: EngineWord,
  params: z.record(z.string().max(64), z.union([z.number(), EngineWord])),
})

export type ForecastReason = z.infer<typeof ForecastReason>

/** How a Forecast stood at the end of one week: the last worked out in it. */
export const ForecastWeek = z.object({
  /** The week's Monday. */
  weekOf: z.iso.date(),
  /** The Athlete's day it was worked out for. */
  day: z.iso.date(),
  /** `low`, `medium` or `high`. */
  confidence: EngineWord,
  /** Null when there was nothing to forecast from. */
  today: ResultRange.nullable(),
  onTheDay: ResultRange.nullable(),
})

export type ForecastWeek = z.infer<typeof ForecastWeek>

/**
 * How the current Phase moved a Forecast: as it stood when the Phase began,
 * the last week kept before it, or the first kept in it when none was, and
 * how each range has moved since. A move is `improved` or `slipped` only
 * when each likely time falls outside the other's range; anything smaller is
 * `held`, since the Forecast cannot show it.
 */
export const PhaseForecast = z.object({
  /** `base`, `build`, `peak`, `taper` or `recovery`. */
  kind: EngineWord,
  /** The Phase's first day. */
  startsOn: z.iso.date(),
  /** Whether the Phase is built towards this Goal Event, its Anchor; each Workout's `purpose` reason names its own. */
  anchor: z.boolean(),
  /** Null with nothing kept before the week of the Forecast's `day`. */
  since: ForecastWeek.nullable(),
  /** `improved`, `held` or `slipped` since then, or null when either has no range. */
  today: EngineWord.nullable(),
  onTheDay: EngineWord.nullable(),
})

export type PhaseForecast = z.infer<typeof PhaseForecast>

/**
 * A Goal Event's Strong Point, what most helps the Athlete towards it, and
 * its Limiter, what holds its Forecast back most, each a code such as
 * `long-session` or `durability` with its numbers, with what would help the
 * Limiter; or, `waiting`, what judging still waits for in its `params`. The
 * phone words each, and skips a code it has no words for.
 */
export const LimiterJudgement = z.object({
  /** `judged` or `waiting`. */
  kind: EngineWord,
  /** Null when nothing meets what the Goal Event needs. */
  strongPoint: ForecastReason.nullable().optional(),
  /** Null when everything does. */
  limiter: ForecastReason.nullable().optional(),
  /** What would help the Limiter; null without one. */
  help: ForecastReason.nullable().optional(),
  /** While `waiting`: the Weeks of the plan judged so far, `weeksNeeded`, and whether a long session has heart rate and the Forecast a range. */
  params: ForecastReason.shape.params.optional(),
})

export type LimiterJudgement = z.infer<typeof LimiterJudgement>

/**
 * A Goal Event's Forecast: what the Athlete could likely do today and on its
 * day if the Season Plan goes as planned, each always a range, how sure
 * TrainWise is, how likely each Target is, what it rests on, what holds it
 * back and what would most help, and how it moved week by week.
 */
export const Forecast = z.object({
  goalEventId: z.uuid(),
  /** The Athlete's day it was worked out for. */
  day: z.iso.date(),
  /** `low`, `medium` or `high`. */
  confidence: EngineWord,
  /** Null with nothing to forecast from, or a Goal Event beyond what TrainWise can forecast; `gaps` says why. */
  today: ResultRange.nullable(),
  onTheDay: ResultRange.nullable(),
  /** The minimum Target's, then the stretch Target's; `outlook` is `likely`, `possible` or `unlikely`. Empty with no range. */
  targets: z
    .array(z.object({ which: EngineWord, target: Target, outlook: EngineWord }))
    .max(2),
  /** What it rests on. */
  factors: z.array(ForecastReason).max(20),
  /** What is missing, or holds the result back. */
  gaps: z.array(ForecastReason).max(20),
  /** What would most help, the most useful first. */
  improvements: z.array(ForecastReason).max(20),
  /** Oldest first, ending with the week of `day`. */
  history: z.array(ForecastWeek).max(MOST_FORECAST_WEEKS),
  /** Null outside every Phase of the current Season Plan; absent from an older API. */
  phase: PhaseForecast.nullable().optional(),
  /** Its Strong Point and Limiter; null for one worked out before they were judged, and absent from an older API. */
  judgement: LimiterJudgement.nullable().optional(),
})

export type Forecast = z.infer<typeof Forecast>
