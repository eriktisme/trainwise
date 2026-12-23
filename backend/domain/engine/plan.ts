import type { Day } from './days'
import type { EnduranceSport } from './inputs'
import type { Intensity } from './intensity'
import type { ReadinessCode } from './readiness'
import type { TemplateName } from './templates'

/** Why the engine decided something, as a stable code and its numbers, so Stage 2 can word it for the Athlete. */
export interface Reason {
  readonly code: ReasonCode
  readonly params: Readonly<Record<string, string | number>>
}

export type ReasonCode =
  | TradeOffReasonCode
  | PhaseReasonCode
  | WeekReasonCode
  | WorkoutReasonCode
  | ProposalReasonCode
  | ReadinessCode

/** What the season gives up, which the Season Plan carries as its trade-offs, each worded in `reasons.ts`. */
export type TradeOffReasonCode =
  | 'goal-event-in-the-past'
  | 'goal-event-during-interruption'
  | 'no-goal-event'
  | 'no-sport-known'
  | 'goal-event-sport-added'
  // Only in a Version before 1.9.0, which planned no strength without a gym.
  | 'strength-needs-gym'
  | 'anchored-on-lower-priority'
  | 'a-events-compete'
  | 'a-events-same-week'
  | 'goal-events-weighed'
  | 'recovery-cut-short'
  | 'taper-cut-short'
  | 'event-during-recovery'
  | 'b-event-in-taper'
  | 'until-cleared'

/** The reasons a Phase carries, each worded in `reasons.ts`. */
export type PhaseReasonCode =
  | 'worked-back-from'
  | 'short-preparation'
  | 'after-goal-event'

/** The reasons a Week carries, each worded in `reasons.ts`. */
export type WeekReasonCode =
  | 'started-from-history'
  | 'no-recent-training'
  | 'progression'
  | 'recovery-week'
  | 'peak-hold'
  | 'taper'
  | 'b-event-mini-taper'
  | 'ramp-capped'
  | 'interruption'
  | 'restart-capped'
  | 'hard-sessions-reduced'
  | 'hard-share-capped'
  | 'rest-already-taken'
  | 'already-done'
  | 'strength-no-room'
  | 'strength-trimmed'
  | 'strength-time-off'
  | 'strength-around-goal-event'
  | 'strength-turned-back'
  | 'strength-made-way'
  | 'long-too-short'
  | 'no-long-before-b-race'
  | 'trimmed-to-ceiling'
  | 'trimmed-to-availability'
  | 'sport-capped'
  | 'no-session-fits'
  | 'mobility-no-room'

/**
 * The reasons a Proposal carries beyond Readiness's own, each worded in
 * `reasons.ts`: a Workout Option chosen, pain eased, Missed Workouts answered
 * or an easier day; and `skipped`, which a Missed Workout no Proposal answers
 * carries instead.
 */
export type ProposalReasonCode =
  | 'moved'
  | 'swapped'
  | 'shortened'
  | 'eased'
  | 'pain-eased'
  | 'pain-lengthened'
  | 'see-a-professional'
  | 'missed-workout'
  | 'skipped'
  | 'readiness'
  | 'easier-day'
  // A Scenario: the what-if a Proposal made from one carries
  | 'scenario'
  // The Exercises of one strength Workout, changed at the Athlete's request
  | 'exercises-changed'
  // More Availability after Weeks done well over plan
  | 'more-availability'
  // Recovery after a race, sized to how long it took
  | 'race-recovery'
  // A day taken out of an Interruption, which the Athlete said they can train on
  | 'out-of-interruption'
  // A Threshold Test in place of a hard session, for a Threshold gone stale
  | 'threshold-test'

/** The reasons a Workout itself carries, each worded in `reasons.ts`. */
export type WorkoutReasonCode =
  // A Workout: what it trains
  | 'purpose'
  | 'goal-event'
  | 'hard-session'
  | 'opener'
  | 'long-session'
  | 'long-session-trimmed'
  | 'easy-session'
  | 'cross-training'
  // A Workout: why that day
  | 'preferred-day'
  | 'double-day'
  | 'long-day'
  | 'hard-days-apart'
  | 'strength-on-hard-day'
  | 'strength-away-from-key-days'
  | 'strength-before-long-session'
  | 'mobility-session'
  | 'around-goal-event'
  | 'easy-restart'
  // A Workout: why that intensity and length
  | 'intensity'
  | 'intervals-grow'
  | 'week-load'
  | 'shortest-session'
  | 'long-capped'
  | 'run-capped'
  | 'work-capped'
  | 'hard-shortened'
  | 'restriction'
  | 'sports-still-possible'
  | 'no-threshold'
  // A Workout: changed by hand, through a Workout Option
  | 'moved'
  | 'swapped'
  | 'shortened'
  | 'eased'
  // A Workout: trimmed so the load builds back gradually after a change that took some away
  | 'builds-back'
  // A Workout: a Goal Event inside a Pain Report's Restriction
  | 'confirm-race'
  // A Workout: a Missed Workout put in its place, or shortened to make room for one
  | 'rescheduled'
  | 'makes-room'
  // A Workout: eased or shortened for Readiness, which the Athlete never chose themselves
  | 'eased-for-readiness'
  | 'shortened-for-readiness'
  | 'swapped-for-readiness'
  // A Workout: made easy, shortened or taken out to recover from a race
  | 'recovering'
  // A strength Workout: an Exercise from the Exercise List and the catalogue one it was sized from
  | 'exercise-sized-from'
  // A Workout: a Threshold Test in place of a hard session
  | 'threshold-test'
  // A Workout: shortened to make room for a Threshold Test in its Week
  | 'room-for-test'
  // A strength Workout: the Athlete changed its Exercises themselves, which a later Version planning it alike keeps
  | 'exercises-yours'
  // A strength Workout: an exercise the Athlete likes in place of its closest catalogue Exercise
  | 'exercise-liked'
  // A strength Workout: an Exercise the Athlete avoids, and the one planned in its place, if any
  | 'exercise-avoided'

export type PhaseKind = 'base' | 'build' | 'peak' | 'taper' | 'recovery'

export type WeekKind =
  | 'loading'
  | 'recovery'
  | 'peak'
  | 'taper'
  | 'event'
  | 'after-event'
  | 'b-event'

export interface Range {
  readonly low: number
  readonly high: number
}

export interface ZoneLabel {
  readonly kind: 'power' | 'pace' | 'heart-rate'
  /** Counted from 1, easiest first. */
  readonly number: number
  readonly name: string | null
}

export interface Targets {
  readonly power: Range | null
  /** Seconds per kilometre, `low` the fastest and `high` the slowest. */
  readonly pace: Range | null
  readonly heartRate: Range | null
  /** The Athlete's own Zone the band sits in, by power for cycling and pace for running when known. */
  readonly zone: ZoneLabel | null
}

export interface Step {
  readonly kind: 'warm-up' | 'work' | 'recovery' | 'cool-down' | 'steady'
  readonly minutes: number
  readonly intensity: Intensity
  readonly targets: Targets
}

export interface IntervalSet {
  readonly repeats: number
  readonly work: Step
  readonly recovery: Step | null
}

export interface EnduranceWorkout {
  readonly kind: 'easy' | 'long' | 'hard'
  readonly date: Day
  /** The place a Proposal kept it in on its day, as `2027-01-07/1`, so its ID holds; absent in a plan `planSeason` made. */
  readonly key?: string
  readonly sport: EnduranceSport
  readonly template: TemplateName
  readonly minutes: number
  readonly trainingLoad: number
  readonly warmUp: Step | null
  readonly main: Step | IntervalSet
  readonly coolDown: Step | null
  readonly reasons: readonly Reason[]
}

/** One set of an exercise: a number of reps, or seconds of a hold such as a plank. */
export type ExerciseSet =
  | { readonly reps: number; readonly seconds: null }
  | { readonly reps: null; readonly seconds: number }

/** The weight to lift: kilograms from the Athlete's history, or else one that leaves this many reps in reserve. */
export type Weight =
  | { readonly kind: 'kilograms'; readonly kilograms: number }
  | { readonly kind: 'reps-in-reserve'; readonly reps: number }

/** One exercise of a strength Workout, in the order the Athlete does them. */
export interface Exercise {
  /** Its TrainWise key, such as `back-squat`, which never changes, or `hevy:` and its Hevy ID for one from the Athlete's Exercise List. */
  readonly exercise: string
  /** The catalogue's name, or the title in Hevy of one from the Exercise List. */
  readonly name: string
  /** The Hevy exercise template it is, so it can be sent there; null for a mobility Exercise, which never is. */
  readonly hevyTemplateId: string | null
  readonly sets: readonly ExerciseSet[]
  /** Each set done once on each side, such as a split squat on each leg. */
  readonly eachSide: boolean
  /** Rest after each set. */
  readonly restSeconds: number
  /** Null for an exercise without weight, such as a plank. */
  readonly weight: Weight | null
  /** For one from the Exercise List, the catalogue Exercise its sets, reps and rest came from. */
  readonly sizedFrom?: string
}

export interface StrengthWorkout {
  readonly kind: 'strength'
  readonly date: Day
  /** The place a Proposal kept it in on its day, as `2027-01-07/1`, so its ID holds; absent in a plan `planSeason` made. */
  readonly key?: string
  readonly sport: 'strength'
  readonly template: TemplateName
  readonly minutes: number
  readonly trainingLoad: number
  /** Text such as `back squat 3x6` in a plan from an engine before 1.3.0, so read them with `exercisesOf`. */
  readonly exercises: readonly Exercise[] | readonly string[]
  readonly reasons: readonly Reason[]
}

/** A short session of holds without weight, which only an Athlete who chose mobility gets, shown on the phone and sent nowhere. */
export interface MobilityWorkout {
  readonly kind: 'mobility'
  readonly date: Day
  /** The place a Proposal kept it in on its day, as `2027-01-07/1`, so its ID holds; absent in a plan `planSeason` made. */
  readonly key?: string
  readonly sport: 'mobility'
  readonly template: TemplateName
  readonly minutes: number
  readonly trainingLoad: number
  readonly exercises: readonly Exercise[]
  readonly reasons: readonly Reason[]
}

/** The Goal Event itself: it has no template or planned Training Load, since the Athlete races it. */
export interface GoalEventWorkout {
  readonly kind: 'goal-event'
  readonly date: Day
  readonly sport: EnduranceSport
  readonly goalEventId: string
  readonly reasons: readonly Reason[]
}

export type Workout =
  | EnduranceWorkout
  | StrengthWorkout
  | MobilityWorkout
  | GoalEventWorkout

export interface Week {
  /** Its Monday. */
  readonly startsOn: Day
  readonly kind: WeekKind
  /** The most Training Load the Week may hold, from the load limit. */
  readonly ceiling: number
  /** The Training Load the Week aimed for. */
  readonly target: number
  /** The Training Load of its Workouts, Goal Events and mobility left out. */
  readonly trainingLoad: number
  /** The minutes of its Workouts, mobility included. */
  readonly minutes: number
  readonly workouts: readonly Workout[]
  readonly reasons: readonly Reason[]
}

export interface Phase {
  readonly kind: PhaseKind
  readonly startsOn: Day
  readonly endsOn: Day
  readonly weeks: readonly Week[]
  readonly reasons: readonly Reason[]
}

export interface SeasonPlan {
  readonly engineVersion: string
  readonly startsOn: Day
  readonly phases: readonly Phase[]
  /** What the season gives up, such as a recovery cut short between two A events. */
  readonly tradeOffs: readonly Reason[]
}

export const reason = (
  code: ReasonCode,
  params: Readonly<Record<string, string | number>> = {}
): Reason => ({ code, params })
