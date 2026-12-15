import { z } from 'zod'

import { StrengthFocus } from './chosen-sports'
import { ForecastReason, ResultRange } from './forecasts'
import { Priority, Target } from './goal-events'
import { PlannedReason } from './season-plans'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's answer.
const EngineWord = z.string().min(1).max(64)

/** A what-if the Athlete may explore on a copy of their Season Plan. */
export const ScenarioChange = z.discriminatedUnion('kind', [
  /** That many hours a week more of a Sport, or fewer when negative, in half hours; the Availability's hours move with them. */
  z.object({
    kind: z.literal('sport-hours'),
    sport: z.enum(['running', 'cycling']),
    hours: z
      .number()
      .min(-20)
      .max(20)
      .multipleOf(0.5)
      .refine((hours) => hours !== 0),
  }),
  /** No training in the Week starting on that Monday, which must still be to come. */
  z.object({ kind: z.literal('miss-week'), weekOf: z.iso.date() }),
  /** Another Priority for one of the Athlete's Goal Events. */
  z.object({
    kind: z.literal('goal-event-priority'),
    goalEventId: z.uuid(),
    priority: Priority,
  }),
  /** One more strength session a week: a first where none is planned, a second where one is. */
  z.object({ kind: z.literal('another-strength') }),
  /** Each week aims for this share of its usual Training Load and hours. */
  z.object({
    kind: z.literal('less-volume'),
    share: z.number().min(0.5).max(0.95).multipleOf(0.05),
  }),
  /** Every strength session built for this Strength Focus. */
  z.object({ kind: z.literal('strength-focus'), focus: StrengthFocus }),
])

export type ScenarioChange = z.infer<typeof ScenarioChange>

/** What `POST /v1/scenarios` takes: the what-if to explore. */
export const ExploreScenario = z.object({ change: ScenarioChange })

export type ExploreScenario = z.infer<typeof ExploreScenario>

/** The payload of the command that makes an explored what-if a Proposal, which the next Update brings for the Athlete to approve. */
export const ProposeScenario = z.object({
  /** The Proposal it drafts, a UUIDv7 made on the phone, so the phone can find it in a later Update. */
  id: z.uuid(),
  change: ScenarioChange,
})

export type ProposeScenario = z.infer<typeof ProposeScenario>

/** What a week holds: its Training Load, and its minutes in all and of each Sport. */
export const WeekTotals = z.object({
  trainingLoad: z.number().nonnegative(),
  minutes: z.number().nonnegative(),
  running: z.number().nonnegative(),
  cycling: z.number().nonnegative(),
  strength: z.number().nonnegative(),
})

export type WeekTotals = z.infer<typeof WeekTotals>

/** One week of the plan as it is beside the Scenario's. */
export const ScenarioWeek = z.object({
  /** Its Monday. */
  startsOn: z.iso.date(),
  /** Whether any of its Workouts differ, even with the same totals. */
  changed: z.boolean(),
  before: WeekTotals,
  after: WeekTotals,
  /** For a week that changes, the Training Engine's reasons for the Scenario's week, only those in `WEEK_REASONS_FOR_PHONE`, as a Version's week sends. */
  reasons: z.array(PlannedReason).max(40),
})

export type ScenarioWeek = z.infer<typeof ScenarioWeek>

/** How a Goal Event would go on one plan: Fitness, Fatigue and Form that morning, and its Forecast. */
export const GoalEventOutlook = z.object({
  /** Null before the Athlete's first Activity. */
  condition: z
    .object({ fitness: z.number(), fatigue: z.number(), form: z.number() })
    .nullable(),
  /** `low`, `medium` or `high`. */
  confidence: EngineWord,
  /** Null with nothing to forecast from, or a Goal Event beyond what TrainWise can forecast. */
  onTheDay: ResultRange.nullable(),
  targets: z
    .array(z.object({ which: EngineWord, target: Target, outlook: EngineWord }))
    .max(2),
  /** What is missing, or holds the result back. */
  gaps: z.array(ForecastReason).max(20),
})

export type GoalEventOutlook = z.infer<typeof GoalEventOutlook>

/** A Goal Event ahead on the plan as it is, `before`, and on the Scenario's, `after`. */
export const ScenarioGoalEvent = z.object({
  goalEventId: z.uuid(),
  before: GoalEventOutlook,
  after: GoalEventOutlook,
})

export type ScenarioGoalEvent = z.infer<typeof ScenarioGoalEvent>

/** A rule a plan would break and the day it breaks it, such as `load-limit`. */
const Breaks = z
  .array(z.object({ code: EngineWord, date: z.iso.date() }))
  .max(100)

/**
 * What `POST /v1/scenarios` answers. Nothing is kept: the real Season Plan
 * and the watch are as they were, and asking again works it out again.
 */
export const Scenario = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('explored'),
    /** Each week from the one holding tomorrow; today stays as planned. */
    weeks: z.array(ScenarioWeek).max(110),
    goalEvents: z.array(ScenarioGoalEvent).max(100),
    /** Trade-offs the Scenario's season makes that the plan as it is does not, such as `a-events-compete`. */
    tradeOffs: z.array(PlannedReason).max(40),
    /**
     * Whether `proposeScenario` can make it a Proposal: `no-change`, it
     * changes nothing; `too-large`, more than one Proposal holds; or
     * `breaks-rules`, a rule under the Athlete's own settings, such as more
     * hours than their Availability gives, named in `breaks`.
     */
    proposal: z.discriminatedUnion('status', [
      z.object({ status: z.literal('possible') }),
      z.object({
        status: z.literal('not possible'),
        reason: EngineWord,
        breaks: Breaks,
      }),
    ]),
  }),
  z.object({
    status: z.literal('refused'),
    /**
     * Why it cannot be explored, such as `goal-event-during-interruption`
     * or `breaks-rules`, with its numbers; the phone words it.
     */
    reason: PlannedReason,
    breaks: Breaks,
  }),
])

export type Scenario = z.infer<typeof Scenario>
