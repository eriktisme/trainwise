import { z } from 'zod'

import { Effort, Sport } from './activities'
import { ForecastReason, ResultRange } from './forecasts'
import { Target } from './goal-events'
import { ReadinessPart } from './readiness'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone.
const EngineWord = z.string().min(1).max(64)

/** An amount planned and done, in the measure's unit. */
const PlannedDone = z.object({
  planned: z.number().nonnegative(),
  done: z.number().nonnegative(),
})

/** A planned band and the average done in it. */
const BandDone = z.object({
  low: z.number().nonnegative(),
  high: z.number().nonnegative(),
  done: z.number().nonnegative(),
})

/**
 * The Week holding a day, planned against done: each Workout with its
 * planned minutes and whether it is done, and each Activity of the Week with
 * the Workout it carried out, if any, and whether it carried it out as
 * written.
 */
export const WeekCard = z.object({
  kind: z.literal('week'),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  /** The Phase and where the Week sits in it, such as week 1 of 4 of `base`. */
  phase: z.object({
    kind: EngineWord,
    week: z.int().positive(),
    of: z.int().positive(),
  }),
  planned: z.object({
    minutes: z.number().nonnegative(),
    trainingLoad: z.number().nonnegative(),
  }),
  done: z.object({
    seconds: z.number().nonnegative(),
    trainingLoad: z.number().nonnegative(),
  }),
  workouts: z
    .array(
      z.object({
        id: z.uuid(),
        date: z.iso.date(),
        sport: Sport,
        /** `easy`, `long`, `hard`, `strength`, `goal-event` and the like, which with `template` names it. */
        kind: EngineWord,
        /** The Training Engine's template, such as `tempo`; null for a Goal Event. */
        template: EngineWord.nullable(),
        /** Null for a Goal Event, which has no planned minutes. */
        minutes: z.number().nonnegative().nullable(),
        /** `done`, `missed`, `planned`, or `no-activity` on a past day not yet marked missed. */
        status: EngineWord,
      })
    )
    .max(50),
  activities: z
    .array(
      z.object({
        id: z.uuid(),
        date: z.iso.date(),
        sport: Sport,
        seconds: z.number().nonnegative(),
        distanceMeters: z.number().nonnegative().nullable(),
        /** The Workout it carried out, or null for an Activity the plan did not hold. */
        workoutId: z.uuid().nullable(),
        /** Whether it carried its Workout out in full; false for one done but not as written. */
        asWritten: z.boolean(),
      })
    )
    .max(100),
})

export type WeekCard = z.infer<typeof WeekCard>

/** One Activity against the Workout it carried out, step by step, with how hard the Athlete said it felt. */
export const WorkoutCard = z.object({
  kind: z.literal('workout'),
  activityId: z.uuid(),
  workoutId: z.uuid(),
  /** The day the Activity started on. */
  date: z.iso.date(),
  sport: Sport,
  /** `completed` or `partly-completed`. */
  completion: EngineWord,
  /** In seconds; null for a Goal Event. */
  time: PlannedDone.nullable(),
  trainingLoad: PlannedDone.nullable(),
  effort: Effort.nullable(),
  /** Null when the Provider sent no intervals for a Workout of more than one step. */
  steps: z
    .array(
      z.object({
        /** `warm-up`, `work`, `recovery`, `cool-down` or `steady`. */
        kind: EngineWord,
        time: PlannedDone.nullable(),
        /** Seconds per kilometre. */
        pace: BandDone.nullable(),
        /** Watts. */
        power: BandDone.nullable(),
        /** Beats per minute. */
        heartRate: BandDone.nullable(),
      })
    )
    .max(100)
    .nullable(),
})

export type WorkoutCard = z.infer<typeof WorkoutCard>

/** Today's Readiness, each part against the Athlete's Usual Range, as the Readiness screen draws it. */
export const ReadinessCard = z.object({
  kind: z.literal('readiness'),
  day: z.iso.date(),
  judgement: EngineWord.nullable(),
  reasons: z
    .array(
      z.object({
        code: EngineWord,
        params: z.record(z.string().max(64), z.union([z.string(), z.number()])),
      })
    )
    .max(100),
  parts: z.array(
    ReadinessPart.pick({
      part: true,
      value: true,
      usualRange: true,
      position: true,
      quality: true,
    })
  ),
})

export type ReadinessCard = z.infer<typeof ReadinessCard>

/** A Goal Event's Forecast range, with each Target and its outlook, as the Forecast screen draws it. */
export const ForecastCard = z.object({
  kind: z.literal('forecast'),
  goalEventId: z.uuid(),
  name: z.string().min(1).max(120),
  date: z.iso.date(),
  /** `A`, `B` or `C`. */
  priority: EngineWord,
  /** The Athlete's day it was worked out for. */
  workedOutOn: z.iso.date(),
  /** `low`, `medium` or `high`. */
  confidence: EngineWord,
  /** Null with no range yet; `gaps` says why. */
  today: ResultRange.nullable(),
  onTheDay: ResultRange.nullable(),
  /** The minimum Target's, then the stretch Target's; `outlook` is `likely`, `possible` or `unlikely`. */
  targets: z
    .array(z.object({ which: EngineWord, target: Target, outlook: EngineWord }))
    .max(2),
  gaps: z.array(ForecastReason).max(20),
})

export type ForecastCard = z.infer<typeof ForecastCard>

/**
 * What the Coach chose to show of the Athlete's data beside its words,
 * built by the server from a tool's answer in the same turn, never from the
 * model's words, and kept with the turn as it was.
 */
export const CoachCard = z.discriminatedUnion('kind', [
  WeekCard,
  WorkoutCard,
  ReadinessCard,
  ForecastCard,
])

export type CoachCard = z.infer<typeof CoachCard>
