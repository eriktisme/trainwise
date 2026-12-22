import { z } from 'zod'

/** Less than planned (shorter, slower, lower), on target, or more. */
export const Verdict = z.enum(['under', 'on-target', 'over'])

/** An amount planned and done: time in seconds, or Training Load. */
export const Amount = z.object({
  planned: z.number().nonnegative(),
  done: z.number().nonnegative(),
  verdict: Verdict,
})

/** A band planned and the average done: pace in seconds per kilometre, power in watts, heart rate in beats per minute. */
export const InBand = z.object({
  low: z.number().nonnegative(),
  high: z.number().nonnegative(),
  done: z.number().nonnegative(),
  verdict: Verdict,
})

/** One planned step next to the part of the Activity that carried it out; a measure is null where nothing was recorded. */
export const StepComparison = z.object({
  kind: z.enum(['warm-up', 'work', 'recovery', 'cool-down', 'steady']),
  time: Amount.nullable(),
  pace: InBand.nullable(),
  power: InBand.nullable(),
  heartRate: InBand.nullable(),
  trainingLoad: Amount.nullable(),
})

/** How an Activity compares with the Workout it carried out. */
export const Comparison = z.object({
  completion: z.enum(['completed', 'partly-completed']),
  /** Null for a Goal Event, which has no planned time or load. */
  time: Amount.nullable(),
  trainingLoad: Amount.nullable(),
  /** Null when Intervals.icu sent no intervals and the Workout has more than one step. */
  steps: z.array(StepComparison).nullable(),
})

/**
 * What became of an Activity on a day an approved Season Plan covers:
 * matched to a Workout without asking, unmatched and waiting for the
 * Athlete's answer, or one of their three answers.
 */
export const ActivityMatch = z.discriminatedUnion('status', [
  z.object({
    status: z.enum(['matched', 'replaced']),
    workoutId: z.uuid(),
    workoutDate: z.iso.date(),
    comparison: Comparison,
  }),
  z.object({ status: z.enum(['unmatched', 'extra', 'not-training']) }),
])

export type ActivityMatch = z.infer<typeof ActivityMatch>

/** The payload of the command that answers what an unmatched Activity was. */
export const ExplainActivity = z.discriminatedUnion('answer', [
  z.object({
    activityId: z.uuid(),
    /** Done in place of this Workout, planned within a week of it. */
    answer: z.literal('replaced'),
    workoutId: z.uuid(),
  }),
  z.object({
    activityId: z.uuid(),
    answer: z.enum(['extra', 'not-training']),
  }),
])

export type ExplainActivity = z.infer<typeof ExplainActivity>

/** Why the API refused an `explainActivity` Command. */
export const MatchRefusal = z.enum([
  'activity not found',
  'activity not waiting',
  'workout not found',
  'workout already done',
])

/** A Workout whose day has ended where the Athlete is, or everywhere without a time zone, with no Activity matched to it or answered as it. */
export const MissedWorkout = z.object({
  workoutId: z.uuid(),
  date: z.iso.date(),
  /** How TrainWise answered it without a Proposal, such as `skipped` with `why`, as the engine's reason codes; absent from an older API or while it waits. */
  reasons: z
    .array(
      // A PlannedReason, written out: season-plans.ts imports activities.ts, which imports this file.
      z.object({
        code: z.string().max(64),
        params: z.record(
          z.string().max(64),
          z.union([z.string().max(64), z.number()])
        ),
      })
    )
    .max(5)
    .optional(),
})

export type MissedWorkout = z.infer<typeof MissedWorkout>
