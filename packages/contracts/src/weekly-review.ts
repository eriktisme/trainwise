import { z } from 'zod'

import { Insight } from './insights'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** The most Workouts a Week ahead carries: a few a day. */
export const MOST_WEEK_WORKOUTS = 42

/**
 * The Weekly Review, as `GLOSSARY.md` defines it: the look back on the Week
 * judged early on Monday, followed by the Week just begun. Its ID is the
 * same for every Update of that Week, so the phone notifies of it once.
 * It asks for nothing itself: `ahead.proposalIds` names the Proposals
 * waiting that would change the Week ahead, which the same Update carries.
 */
export const WeeklyReview = z.object({
  id: z.uuid(),
  /** The Monday of the Week judged. */
  weekOf: z.iso.date(),
  /** Whether it was a Kept Week. */
  kept: z.boolean(),
  /** The Training Load planned for it, as accepted Proposals changed it, and done, over the days no Interruption took. */
  plannedLoad: z.int().nonnegative(),
  doneLoad: z.int().nonnegative(),
  /** The Phase that held it and how many of its Weeks judged so far were kept, this one included; null outside every Phase. */
  phase: z
    .object({
      kind: EngineWord,
      kept: z.int().nonnegative(),
      judged: z.int().positive(),
    })
    .nullable(),
  /** The smaller Wins raised in it, which notified no one and wait for this. */
  wins: z.array(Insight).max(20),
  /** How the Week moved each Goal Event's Forecast of today, `improved`, `held` or `slipped`, or null without a range at both ends. */
  forecasts: z
    .array(z.object({ goalEventId: z.uuid(), today: EngineWord.nullable() }))
    .max(100),
  /** The Week just begun, as the current Season Plan holds it. */
  ahead: z.object({
    weekOf: z.iso.date(),
    workoutIds: z.array(z.uuid()).max(MOST_WEEK_WORKOUTS),
    /** The day with the most planned Training Load, or null with none planned. */
    hardestDay: z.iso.date().nullable(),
    /** The Proposals waiting that change one of its days; empty when the Week is as accepted. */
    proposalIds: z.array(z.uuid()).max(20),
  }),
})

export type WeeklyReview = z.infer<typeof WeeklyReview>
