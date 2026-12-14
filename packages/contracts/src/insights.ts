import { z } from 'zod'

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
 * what it suggests, and the day it was raised. Its ID never changes while
 * it holds, so the phone notifies of it once.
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
})

export type Insight = z.infer<typeof Insight>

/**
 * The payload of the Command that dismisses an Insight on every phone of the
 * Athlete's: it stops arriving, also when it reopens under the same ID.
 */
export const DismissInsight = z.object({ id: z.uuid() })

export type DismissInsight = z.infer<typeof DismissInsight>
