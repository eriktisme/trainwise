import { z } from 'zod'

import { ResultRange } from './forecasts'
import { GoalEventSport, Priority, Target } from './goal-events'

// A word the Training Engine uses, open, so an engine with a new one still makes a valid Export.
const EngineWord = z.string().min(1).max(64)

/** The version of the Export's shape; a change a script could trip on makes a new one. */
export const EXPORT_VERSION = 2

/** How long an Export Token lasts from when it was made or last renewed. */
export const EXPORT_TOKEN_DAYS = 90

/** A reason the Training Engine gives, as a stable code and its numbers, as the app words it. */
export const ExportReason = z.object({
  code: EngineWord,
  params: z.record(z.string(), z.union([z.number(), z.string()])),
})

/** A Workout as a Proposal found or left it: enough to say what changed, not its every step. */
export const ExportWorkout = z.object({
  date: z.iso.date(),
  /** `easy`, `long`, `hard`, `strength`, `mobility` or `goal-event`. */
  kind: EngineWord,
  sport: EngineWord,
  /** Null for a Goal Event, which the Athlete races. */
  minutes: z.number().nonnegative().nullable(),
  trainingLoad: z.number().nonnegative().nullable(),
  /** The session it is built from, such as `tempo`; null for a Goal Event. */
  template: EngineWord.nullable(),
  /** The Goal Event it is; null for any other Workout. */
  goalEventId: z.uuid().nullable(),
})

export type ExportWorkout = z.infer<typeof ExportWorkout>

/** A Goal Event's range of today, as it stood; null with nothing to forecast from. */
const TodayRange = z.object({
  goalEventId: z.uuid(),
  today: ResultRange.nullable(),
})

/** One Week as it was judged, with what its Weekly Review looked back on. */
export const ExportWeek = z.object({
  /** The Week's Monday. */
  weekOf: z.iso.date(),
  /** Whether it was a Kept Week. */
  kept: z.boolean(),
  /** The Training Load planned for it, as accepted Proposals changed it, and done, over the days no Interruption took, each whole, as the phone shows them. */
  plannedLoad: z.int().nonnegative(),
  doneLoad: z.int().nonnegative(),
  /** The Phase of the current Season Plan holding it, and how many of that Phase's Weeks judged by then were kept; null outside every Phase. */
  phase: z
    .object({
      kind: EngineWord,
      kept: z.int().nonnegative(),
      judged: z.int().positive(),
    })
    .nullable(),
  /** Each Goal Event's range of today when the Week was judged; empty for a Week judged before they were kept. */
  forecastsWhenJudged: z.array(TodayRange),
  /** How the Week moved each Goal Event's Forecast of today: `improved`, `held` or `slipped`, or null without a range at both ends. */
  forecastMoves: z.array(
    z.object({ goalEventId: z.uuid(), today: EngineWord.nullable() })
  ),
})

export type ExportWeek = z.infer<typeof ExportWeek>

/** A Proposal drafted in the range, with what it changed, why, and the Athlete's answer. */
export const ExportProposal = z.object({
  id: z.uuid(),
  draftedAt: z.iso.datetime(),
  /** Why it was proposed, as the Training Engine's reason codes. */
  reasons: z.array(ExportReason),
  /** Each Workout it adds, removes, moves or changes: as it was, null for one added, and as it would be, null for one removed. */
  changes: z.array(
    z.object({
      before: ExportWorkout.nullable(),
      after: ExportWorkout.nullable(),
    })
  ),
  /** `approved`, `declined`, `withdrawn` when what it answered changed first, or null while it waits or was left behind by a newer plan. */
  answer: z.enum(['approved', 'declined', 'withdrawn']).nullable(),
  answeredAt: z.iso.datetime().nullable(),
})

export type ExportProposal = z.infer<typeof ExportProposal>

/** A Threshold Proposal the Athlete answered in the range; one never answered is not kept. */
export const ExportThresholdProposal = z.object({
  id: z.uuid(),
  sport: EngineWord,
  measure: EngineWord,
  /** Null for a first Threshold; never null in version 1. */
  current: z.number().nullable(),
  proposed: z.number(),
  /** The day of its newest evidence. */
  evidenceThrough: z.iso.date(),
  answer: z.enum(['approved', 'declined', 'withdrawn']),
  answeredAt: z.iso.datetime(),
})

/** How a Goal Event's Forecast stood at the end of one week. */
export const ExportForecastWeek = z.object({
  /** The week's Monday. */
  weekOf: z.iso.date(),
  /** The Athlete's day it was worked out for. */
  day: z.iso.date(),
  /** How sure TrainWise was: `low`, `medium` or `high`. */
  confidence: EngineWord,
  /** The likely result if the Goal Event were today, and on its day if the plan is followed; null with nothing to forecast from. */
  today: ResultRange.nullable(),
  onTheDay: ResultRange.nullable(),
  /** How likely each Target was: `likely`, `possible` or `unlikely`. */
  targets: z.array(z.object({ which: EngineWord, outlook: EngineWord })),
})

/** A Goal Event of the range, or one forecast in it, with its Forecast week by week, oldest first. */
export const ExportGoalEvent = z.object({
  id: z.uuid(),
  name: z.string(),
  date: z.iso.date(),
  sport: GoalEventSport,
  distanceMeters: z.int().positive(),
  priority: Priority,
  minimumTarget: Target,
  stretchTarget: Target.nullable(),
  forecasts: z.array(ExportForecastWeek),
})

/** An Activity on a day of the range, where the Athlete was. */
export const ExportActivity = z.object({
  id: z.uuid(),
  /** The Athlete's own day it started on. */
  on: z.iso.date(),
  startedAt: z.iso.datetime(),
  sport: EngineWord,
  name: z.string(),
  durationSeconds: z.int().nonnegative(),
  distanceMeters: z.int().nonnegative().nullable(),
  elevationGainMeters: z.int().nonnegative().nullable(),
  trainingLoad: z.int().nonnegative(),
  averageHeartRate: z.int().positive().nullable(),
  averagePower: z.int().nonnegative().nullable(),
  /** Whether the Provider marks it a race; null when it did not say. */
  race: z.boolean().nullable(),
  /** False when the Athlete said it was not training, so no Kept Week counts it. */
  counted: z.boolean(),
  /** What matching made of it: `matched`, `unmatched`, `replaced`, `extra` or `not-training`, and the Workout it carried out; null before matching. */
  match: z
    .object({ status: EngineWord, workoutId: z.uuid().nullable() })
    .nullable(),
})

/**
 * The Export, as `GLOSSARY.md` names it: the Athlete's own training story
 * for the Weeks from the one holding `from` to the one holding `to`, as one
 * versioned document. Reading it changes nothing.
 */
export const AthleteExport = z.object({
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.iso.datetime(),
  /** The Monday of the first Week and the Sunday of the last. */
  from: z.iso.date(),
  to: z.iso.date(),
  /** The time zone the Athlete's days are counted in, as their phone last sent it; null when it never did, and days are UTC. */
  timeZone: z.string().nullable(),
  /** Every Week of the range that was judged, oldest first. */
  weeks: z.array(ExportWeek),
  /** Every Proposal drafted on a day of the range, oldest first. */
  proposals: z.array(ExportProposal),
  thresholdProposals: z.array(ExportThresholdProposal),
  goalEvents: z.array(ExportGoalEvent),
  activities: z.array(ExportActivity),
})

export type AthleteExport = z.infer<typeof AthleteExport>

/** The Athlete's Export Token, without the token itself, which only making it shows. */
export const ExportToken = z.object({
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  // When it last opened an Export, or null if it never has, so a token the Athlete did not use shows.
  lastUsedAt: z.iso.datetime().nullable(),
})

export type ExportToken = z.infer<typeof ExportToken>

/** `GET /v1/export-token`: the one the Athlete holds, or none. */
export const ExportTokenState = z.object({ token: ExportToken.nullable() })

export type ExportTokenState = z.infer<typeof ExportTokenState>

/** `POST /v1/export-token`: a new token, replacing any before it, shown this once. */
export const MadeExportToken = ExportToken.extend({ token: z.string().min(1) })

export type MadeExportToken = z.infer<typeof MadeExportToken>
