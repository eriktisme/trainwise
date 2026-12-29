import { z } from 'zod'

import { ResultRange } from './forecasts'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** The most Insights open at once: one per Goal Event, at most 100, and a few more of the other kinds. */
export const MOST_INSIGHTS = 120

/**
 * What an Insight suggests the Athlete look at: a `proposal` or a
 * `threshold-proposal` by its ID, which the same Update carries while it
 * waits. A kind the phone does not know, such as a Scenario later, is
 * shown without its link.
 */
export const InsightSuggestion = z.object({
  kind: EngineWord,
  id: z.uuid(),
})

export type InsightSuggestion = z.infer<typeof InsightSuggestion>

/**
 * Something TrainWise noticed that the Athlete should know, as an Update
 * carries it while it holds: its kind, such as `fatigue-rising`, the reason
 * code and numbers the phone words, and skips when it has no words for one,
 * what it suggests, the day it was raised, whether it is a Win, and whether
 * the phone notifies of it. Its ID never changes while it holds, so the
 * phone notifies of it once.
 */
export const Insight = z.object({
  id: z.uuid(),
  kind: EngineWord,
  reason: z.object({
    code: EngineWord,
    params: z.record(z.string().max(64), z.union([z.number(), EngineWord])),
  }),
  suggests: InsightSuggestion.nullable(),
  raisedOn: z.iso.date(),
  /** A Win says something went well, so the phone shows it apart from one that asks the Athlete to watch something. An older API sends no Wins. */
  win: z.boolean().default(false),
  /** False for a smaller Win, which waits for the Weekly Review rather than interrupting the Athlete. */
  notifies: z.boolean().default(true),
})

export type Insight = z.infer<typeof Insight>

/** How long a Win holds, in days; a copy of the Training Engine's, which its spec compares. */
export const WIN_DAYS = 7

/**
 * Whether an Insight still shows on `today` to an Athlete without access,
 * for whom nothing works out any more whether it holds: as long as a Win
 * does, from the day it was raised. Both days are YYYY-MM-DD.
 */
export const showsWithoutAccess = (
  { raisedOn }: Pick<Insight, 'raisedOn'>,
  today: string
): boolean =>
  Date.parse(today) - Date.parse(raisedOn) < WIN_DAYS * 24 * 60 * 60 * 1000

/**
 * The payload of the Command that dismisses an Insight on every phone of the
 * Athlete's: it stops arriving, also when it reopens under the same ID.
 */
export const DismissInsight = z.object({ id: z.uuid() })

export type DismissInsight = z.infer<typeof DismissInsight>

/** The most race results an Update carries: the A and B Goal Events raced in the last six weeks. */
export const MOST_RACE_RESULTS = 20

/**
 * How an A or B Goal Event raced in the last six weeks went, as its race
 * recap noticed it: how long the race took, and the range on the day its
 * last Forecast gave before the race, or null with none. It outlives the
 * recap's Insight, so the phone can show the race after the recap passes.
 */
export const RaceResult = z.object({
  goalEventId: z.uuid(),
  resultSeconds: z.int().positive(),
  forecast: ResultRange.nullable(),
})

export type RaceResult = z.infer<typeof RaceResult>
