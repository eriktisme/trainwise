import type { Day, Weekday } from './days'

/*
 * The engine's own inputs. Contexts map their records onto these, so the
 * engine never imports a context and a context can change its tables freely.
 */

export type EnduranceSport = 'running' | 'cycling'

export type PlannedSport = EnduranceSport | 'strength'

export type Priority = 'A' | 'B' | 'C'

export type Target =
  | { readonly kind: 'finish' }
  | { readonly kind: 'time'; readonly seconds: number }

export interface GoalEvent {
  readonly id: string
  readonly name: string
  readonly date: Day
  readonly sport: EnduranceSport
  readonly distanceMeters: number
  readonly priority: Priority
  readonly minimumTarget: Target
  readonly stretchTarget: {
    readonly kind: 'time'
    readonly seconds: number
  } | null
}

export type TimeOfDay = 'morning' | 'midday' | 'evening'

export interface Availability {
  readonly hoursPerWeek: number
  readonly preferredDays: readonly {
    readonly day: Weekday
    readonly times: readonly TimeOfDay[]
  }[]
  readonly doubleDays: readonly Weekday[]
  readonly gymAccess: boolean
}

export type InterruptionType =
  | 'holiday'
  | 'travel'
  | 'illness'
  | 'injury'
  | 'surgery'
  /** Busy with work or life: never a Restriction, never until cleared. */
  | 'busy'

export type Restriction =
  | 'no-training'
  | 'no-running'
  | 'easy-only'
  | 'easy-cycling-only'

export interface Interruption {
  readonly id: string
  readonly type: InterruptionType
  readonly startsOn: Day
  /** Null while it runs until cleared. */
  readonly endsOn: Day | null
  readonly restriction: Restriction | null
  /** For busy time off: whether the Athlete asked to ease back in afterwards. */
  readonly easeBack?: boolean
}

/** One Zone, by the top of its band: a percent of the Threshold, or beats per minute for heart rate; the top Zone may have none. */
export interface Zone {
  readonly name: string | null
  readonly upTo: number | null
}

export interface SportThresholds {
  readonly sport: EnduranceSport
  /** Metres per second. */
  readonly thresholdPace: number | null
  /** Watts. */
  readonly thresholdPower: number | null
  readonly thresholdHeartRate: number | null
  /** Ceilings in percent of the threshold pace, slowest first. */
  readonly paceZones: readonly Zone[]
  /** Ceilings in percent of the threshold power, easiest first. */
  readonly powerZones: readonly Zone[]
  /** Ceilings in beats per minute, lowest first. */
  readonly heartRateZones: readonly Zone[]
}

/** What the engine needs of one Activity: the day it was done and its Training Load. */
export interface RecentActivity {
  readonly on: Day
  readonly sport: EnduranceSport | 'strength' | 'mobility'
  readonly trainingLoad: number
}

/** One set the Athlete lifted, from their strength history: the heaviest recent set of an exercise is enough. */
export interface Lift {
  /** The exercise's TrainWise key, such as `back-squat`; one the engine does not know is ignored. */
  readonly exercise: string
  readonly kilograms: number
  readonly reps: number
}

export type StrengthHistory = readonly Lift[]

export interface PlanInput {
  /** The first day Workouts may be planned on, usually today; the engine never reads a clock. */
  readonly startsOn: Day
  readonly goalEvents: readonly GoalEvent[]
  readonly availability: Availability
  readonly interruptions: readonly Interruption[]
  readonly thresholds: readonly SportThresholds[]
  /** At least the four weeks before `startsOn`; older ones are ignored. */
  readonly recentActivities: readonly RecentActivity[]
  /** What the Athlete lifted, to set each exercise's weight; absent or empty plans two reps in reserve instead. */
  readonly strengthHistory?: StrengthHistory
  /**
   * The Athlete's Chosen Sports. Absent for one who never chose, whose
   * endurance Sports come from their Goal Events and recent Activities, and
   * who gets strength whenever they can get to a gym.
   */
  readonly sports?: readonly PlannedSport[]
}
