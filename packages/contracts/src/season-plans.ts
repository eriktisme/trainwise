import { z } from 'zod'

import { Sport } from './activities'
import { FuellingStep } from './fuelling'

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

/** The payload of the command that keeps the Season Plan as it is and stops offering a Draft. */
export const DeclineSeasonPlan = z.object({ id: z.uuid() })

export type DeclineSeasonPlan = z.infer<typeof DeclineSeasonPlan>

// A word the Training Engine uses, such as `build` or `threshold-run`: open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** One exercise of a strength Workout, in the order the Athlete does them. */
export const PlannedExercise = z.object({
  /**
   * Its TrainWise key, such as `back-squat`, which never changes; the phone
   * names it, as it names a Workout Template. For one from the Athlete's
   * Exercise List in Hevy, its title with hyphens for spaces, such as
   * `Goblet-Squat`, which a phone older than `name` shows as the title.
   */
  exercise: EngineWord,
  /** The title in Hevy of one from the Athlete's Exercise List, which the phone shows as it is; absent for a catalogue one. */
  name: z.string().min(1).max(200).optional(),
  /** The Hevy ID of one from the Exercise List, which the phone names it by as `hevy:` and the ID when the Athlete changes it; absent for a catalogue one and from an older API. */
  hevyTemplateId: z.string().min(1).max(64).optional(),
  /** For one from the Exercise List, the catalogue key its sets, reps and rest came from, whose range the Athlete may change them within; absent from an older API. */
  sizedFrom: EngineWord.optional(),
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

// A band of the Athlete's own numbers, `low` to `high`.
const Band = z.object({ low: z.number(), high: z.number() })

/**
 * One step of a Workout as the engine planned it, which any number of its
 * Version's Workouts can share. Its bands are its Version's `targets` at its
 * own `targets`, or else the first there for the Workout's Sport and the
 * step's `intensity`.
 */
export const PlannedStep = z.object({
  /** `warm-up`, `work`, `recovery`, `cool-down` or `steady`. */
  kind: EngineWord,
  /** Absent for a step that is the whole Workout, which takes the Workout's minutes. */
  minutes: z.number().positive().optional(),
  /** Such as `endurance` or `threshold`, which reads as an effort when there is no band. */
  intensity: EngineWord,
  /**
   * Its bands' place in its Version's `targets`, only when they are not the
   * first there for its Sport and intensity, as those of a day kept from an
   * earlier Version, or of a Workout a Proposal changed, may not be; absent
   * from an older API.
   */
  targets: z.int().nonnegative().optional(),
})

export type PlannedStep = z.infer<typeof PlannedStep>

/**
 * The bands of steps of one Sport at one intensity, which the engine sets
 * from the Athlete's Thresholds alone. The first for each Sport and intensity
 * are those of the Version's last Workouts, so a phone older than a step's
 * own `targets` shows those; a day kept from an earlier Version, or a Workout
 * a Proposal changed after a new Threshold, may add others after them. A band
 * is absent when the Athlete has no Threshold for it.
 */
export const StepTargets = z.object({
  sport: Sport,
  intensity: EngineWord,
  /** The Athlete's own Zone the bands sit in, counted from 1, or null when unknown. */
  zone: z.int().positive().nullable(),
  /** Watts. */
  power: Band.optional(),
  /** Seconds per kilometre, `low` the fastest. */
  pace: Band.optional(),
  /** Beats per minute. */
  heartRate: Band.optional(),
})

export type StepTargets = z.infer<typeof StepTargets>

/**
 * Why the Training Engine decided something, by its reason code, such as
 * `hard-days-apart`, and the IDs and numbers it names. The code is open, so a
 * phone skips one it has no words for.
 */
export const PlannedReason = z.object({
  code: EngineWord,
  params: z.record(
    z.string().max(64),
    z.union([z.string().max(64), z.number()])
  ),
})

export type PlannedReason = z.infer<typeof PlannedReason>

/** Something a Version gave up and why, such as a Sport added back for a Goal Event. */
export const PlannedTradeOff = PlannedReason

export type PlannedTradeOff = PlannedReason

/** One Workout of a Season Plan, as much of it as the phone shows. */
export const PlannedWorkout = z.object({
  /** Its ID, which an Activity's `match` names, kept from Version to Version for the same day and place; absent from an older API. */
  id: z.uuid().optional(),
  date: z.iso.date(),
  sport: Sport,
  /** `easy`, `long`, `hard`, `strength`, `mobility` or `goal-event`. */
  kind: EngineWord,
  /** The Workout Template it comes from, such as `threshold-run`; null for a Goal Event. */
  template: EngineWord.nullable(),
  /** Null for a Goal Event, which the Athlete races rather than trains. */
  minutes: z.number().nonnegative().nullable(),
  trainingLoad: z.number().nonnegative().nullable(),
  /** The Goal Event it is, for a Goal Event's own day. */
  goalEventId: z.uuid().nullable(),
  /** The main set's repeats and the minutes of each, or null for a steady, strength or mobility Workout. */
  intervals: z
    .object({
      repeats: z.int().positive(),
      minutes: z.number().positive(),
    })
    .nullable(),
  /** The Athlete's own Zone its main set sits in, counted from 1, or null when unknown. */
  zone: z.int().positive().nullable(),
  /** A strength or mobility Workout's place in its Version's `exerciseLists`; absent for any other Workout, one drafted before exercises were structured, or from an older API. */
  exerciseList: z.int().nonnegative().optional(),
  /**
   * A run's or ride's steps in order, each its place in its Version's `steps`.
   * A set's `work` step is done `intervals.repeats` times, with the
   * `recovery` after it once fewer, between them. Absent from an older API,
   * and for strength, mobility and a Goal Event.
   */
  steps: z.array(z.int().nonnegative()).max(30).optional(),
  /**
   * Why the engine placed it, what it trains, why on its day, and why this
   * hard and this long, each its place in its Version's `reasons`. Absent from
   * an older API, and for a Workout an engine before 1.5.0 planned.
   */
  reasons: z.array(z.int().nonnegative()).max(30).optional(),
  /**
   * How to fuel a run or ride long enough to need it, before, during and
   * after; absent for a shorter one, strength, a Goal Event, and from an
   * older API. Sent with each Workout rather than once for the Version, since
   * it needs no table of its own on the phone and the repeats all but vanish
   * once compressed.
   */
  fuelling: z.array(FuellingStep).max(10).optional(),
})

export type PlannedWorkout = z.infer<typeof PlannedWorkout>

/**
 * The Week reasons the API sends and the phone puts in words; the rest, such
 * as each Week's load limit, stay on the server, and so does
 * `strength-day-freed`, which only engines 1.19.0 and 1.20.0 made. A code
 * added here needs words on the phone, which its type checker asks for.
 */
export const WEEK_REASONS_FOR_PHONE = [
  'long-too-short',
  'strength-no-room',
  'strength-trimmed',
  'strength-time-off',
  'strength-around-goal-event',
  'strength-turned-back',
  'strength-made-way',
  'no-session-fits',
  'mobility-no-room',
] as const

export type WeekReasonForPhone = (typeof WEEK_REASONS_FOR_PHONE)[number]

/** Seven days of a Phase. */
export const PlannedWeek = z.object({
  /** Its Monday. */
  startsOn: z.iso.date(),
  /** Such as `loading`, `recovery` or `taper`. */
  kind: EngineWord,
  /** The Training Load of its Workouts, Goal Events and mobility left out. */
  trainingLoad: z.number().nonnegative(),
  minutes: z.number().nonnegative(),
  /** The most Training Load its Workouts may hold under the load limit, which an Athlete's change to a strength Workout keeps to; absent from an older API. */
  loadLimit: z.number().nonnegative().optional(),
  workouts: z.array(PlannedWorkout),
  /** Why the Week holds what it does, such as a long session left out, each its place in its Version's `reasons`; absent from an older API. */
  reasons: z.array(z.int().nonnegative()).max(30).optional(),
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

/**
 * One change the Athlete made to what the Training Engine plans from, such
 * as `goal-event-added` with its name and day, `time-off-added` with its
 * days, or `availability`; a kind is open, so an API naming a new one never
 * stops an older phone's Update.
 */
export const InputChange = z.object({
  kind: z.string().min(1).max(64),
  /** A Goal Event's name. */
  name: z.string().max(200).optional(),
  /** A Goal Event's day, or time off's first day. */
  date: z.iso.date().optional(),
  /** Time off's last day, or null while it runs until cleared. */
  endsOn: z.iso.date().nullable().optional(),
  /** On a Draft: the Athlete declined this change in an earlier Draft. */
  declinedBefore: z.boolean().optional(),
})

export type InputChange = z.infer<typeof InputChange>

/** What the plan leaves out after the Athlete declined a Draft, until a later Draft holds it or they undo it. */
export const NotPlanned = z.object({
  /** The Draft they declined. */
  draftId: z.uuid(),
  declinedAt: z.iso.datetime(),
  changes: z.array(InputChange).max(100),
})

export type NotPlanned = z.infer<typeof NotPlanned>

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
   * Each distinct list of exercises its strength and mobility Workouts ask for, once, since
   * dozens of Workouts share a few; absent from an older API.
   */
  exerciseLists: z.array(z.array(PlannedExercise).max(30)).max(200).optional(),
  /** Each distinct step its Workouts take, once, since hundreds of steps share a few dozen; absent from an older API. */
  steps: z.array(PlannedStep).max(500).optional(),
  /** Each distinct set of bands its steps ask for, once; absent from an older API. */
  targets: z.array(StepTargets).max(100).optional(),
  /** Each distinct reason its Workouts and Weeks give, once, since hundreds of Workouts share a few hundred; absent from an older API. */
  reasons: z.array(PlannedReason).max(2000).optional(),
  /** What the season gives up, in the engine's order; absent from an older API. */
  tradeOffs: z.array(PlannedTradeOff).max(100).optional(),
  /** For a Draft: what the Athlete changed since the plan it was drafted on; absent from an older API. */
  changes: z.array(InputChange).max(100).optional(),
  /** Which shape of a Version the API sent, raised whenever it starts sending more; absent from an older API. */
  format: z.int().nonnegative().optional(),
})

export type SeasonPlanVersion = z.infer<typeof SeasonPlanVersion>

/** The Athlete's current Season Plan and the Draft waiting for their approval, each null when there is none. */
export const SeasonPlans = z.object({
  current: SeasonPlanVersion.nullable(),
  draft: SeasonPlanVersion.nullable(),
})

export type SeasonPlans = z.infer<typeof SeasonPlans>

/**
 * The shape of a Version this build sends or keeps, its `format`. Raise it
 * whenever a Version gains a field, or the API sends more of it, so each
 * phone gets the Versions it holds again, once, rather than a phone migration
 * forgetting them. 2 sends the current one with the days before its first,
 * 3 a Draft with its `changes`, 4 each long Workout's `fuelling`, and 5 each
 * Week's `loadLimit` and each exercise's `hevyTemplateId` and `sizedFrom`.
 */
export const SEASON_PLAN_FORMAT = 5

/**
 * The query parameter a phone names the lowest `format` of the Versions it
 * holds in, beside `?seasonPlans=`, so the API sends them again once that
 * differs from what both of them know; a phone without it is matched by IDs alone.
 */
export const SEASON_PLAN_FORMAT_PARAMETER = 'seasonPlanFormat'

/** The query parameter a phone names its own `SEASON_PLAN_FORMAT` in, the newest it can keep. */
export const SEASON_PLAN_FORMAT_KNOWN_PARAMETER = 'seasonPlanFormatKnown'

/**
 * The Versions a phone already holds, as it sends them back with an Update in
 * `?seasonPlans=`. A Version never changes once drafted, so its ID is enough,
 * with its `format`: the API leaves `seasonPlans` out of a page when both match.
 */
export const heldSeasonPlans = (
  current: string | null,
  draft: string | null
): string => `${current ?? ''}.${draft ?? ''}`
