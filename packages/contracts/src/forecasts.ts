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
})

export type Forecast = z.infer<typeof Forecast>
