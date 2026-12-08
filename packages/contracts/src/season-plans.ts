import { z } from 'zod'

import { Sport } from './activities'

/** The payload of the command that asks the Training Engine for a Draft of the Season Plan. */
export const DraftSeasonPlan = z.object({
  /** A UUIDv7, made on the phone, which the Draft keeps, so the phone can approve it. */
  id: z.uuid(),
  /** The first day it may plan, the phone's today, as an ISO 8601 calendar date. */
  startsOn: z.iso.date(),
})

export type DraftSeasonPlan = z.infer<typeof DraftSeasonPlan>

/** The payload of the command that makes a Draft the Athlete's current Season Plan. */
export const ApproveSeasonPlan = z.object({ id: z.uuid() })

export type ApproveSeasonPlan = z.infer<typeof ApproveSeasonPlan>

// A word the Training Engine uses, such as `build` or `threshold-run`: open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** One exercise of a strength Workout, in the order the Athlete does them. */
export const PlannedExercise = z.object({
  /** Its TrainWise key, such as `back-squat`, which never changes; the phone names it, as it names a Workout Template. */
  exercise: EngineWord,
  /** How many sets, each alike. */
  sets: z.int().positive().max(20),
  /** The reps of each set, or null for a hold. */
  reps: z.int().positive().nullable(),
  /** The seconds of each set for a hold such as a plank, otherwise null. */
  seconds: z.int().positive().nullable(),
  /** Each set done once on each side, such as a split squat on each leg. */
  eachSide: z.boolean(),
  /** Rest after each set. */
  restSeconds: z.int().nonnegative(),
  /** The weight from the Athlete's strength history, or null until there is one. */
  kilograms: z.number().positive().nullable(),
  /** Without a weight, lift one that leaves this many reps in reserve; null with a weight or for an exercise without one. */
  repsInReserve: z.int().nonnegative().nullable(),
})

export type PlannedExercise = z.infer<typeof PlannedExercise>

/** One Workout of a Season Plan, as much of it as the phone shows. */
export const PlannedWorkout = z.object({
  /** Its ID, which an Activity's `match` names, kept from Version to Version for the same day and place; absent from an older API. */
  id: z.uuid().optional(),
  date: z.iso.date(),
  sport: Sport,
  /** `easy`, `long`, `hard`, `strength` or `goal-event`. */
  kind: EngineWord,
  /** The Workout Template it comes from, such as `threshold-run`; null for a Goal Event. */
  template: EngineWord.nullable(),
  /** Null for a Goal Event, which the Athlete races rather than trains. */
  minutes: z.number().nonnegative().nullable(),
  trainingLoad: z.number().nonnegative().nullable(),
  /** The Goal Event it is, for a Goal Event's own day. */
  goalEventId: z.uuid().nullable(),
  /** The main set's repeats and the minutes of each, or null for a steady or strength Workout. */
  intervals: z
    .object({
      repeats: z.int().positive(),
      minutes: z.number().positive(),
    })
    .nullable(),
  /** The Athlete's own Zone its main set sits in, counted from 1, or null when unknown. */
  zone: z.int().positive().nullable(),
  /** A strength Workout's place in its Version's `exerciseLists`; absent for any other Workout, one drafted before exercises were structured, or from an older API. */
  exerciseList: z.int().nonnegative().optional(),
})

export type PlannedWorkout = z.infer<typeof PlannedWorkout>

/** Seven days of a Phase. */
export const PlannedWeek = z.object({
  /** Its Monday. */
  startsOn: z.iso.date(),
  /** Such as `loading`, `recovery` or `taper`. */
  kind: EngineWord,
  /** The Training Load of its Workouts, Goal Events left out. */
  trainingLoad: z.number().nonnegative(),
  minutes: z.number().nonnegative(),
  workouts: z.array(PlannedWorkout),
})

export type PlannedWeek = z.infer<typeof PlannedWeek>

/** A stretch of the Season Plan with one purpose. */
export const PlannedPhase = z.object({
  /** `base`, `build`, `peak`, `taper` or `recovery`. */
  kind: EngineWord,
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  weeks: z.array(PlannedWeek),
})

export type PlannedPhase = z.infer<typeof PlannedPhase>

/** One Version of the Season Plan, as the phone keeps it. */
export const SeasonPlanVersion = z.object({
  id: z.uuid(),
  /** The Version that was current when this one was drafted, or null when none was. */
  basedOnId: z.uuid().nullable(),
  draftedAt: z.iso.datetime(),
  /** When the Athlete approved it, or null for a Draft. */
  approvedAt: z.iso.datetime().nullable(),
  /** Its first day. */
  startsOn: z.iso.date(),
  phases: z.array(PlannedPhase),
  /**
   * Each distinct list of exercises its strength Workouts ask for, once, since
   * dozens of Workouts share a few; absent from an older API.
   */
  exerciseLists: z.array(z.array(PlannedExercise).max(30)).max(200).optional(),
})

export type SeasonPlanVersion = z.infer<typeof SeasonPlanVersion>

/** The Athlete's current Season Plan and the Draft waiting for their approval, each null when there is none. */
export const SeasonPlans = z.object({
  current: SeasonPlanVersion.nullable(),
  draft: SeasonPlanVersion.nullable(),
})

export type SeasonPlans = z.infer<typeof SeasonPlans>

/**
 * The Versions a phone already holds, as it sends them back with an Update in
 * `?seasonPlans=`. A Version never changes once drafted, so its ID is enough:
 * the API leaves `seasonPlans` out of a page when this matches what it has.
 */
export const heldSeasonPlans = (
  current: string | null,
  draft: string | null
): string => `${current ?? ''}.${draft ?? ''}`
