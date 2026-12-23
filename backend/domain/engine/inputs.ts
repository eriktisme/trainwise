import type { DayOfForm } from './condition'
import type { Day, Weekday } from './days'
import type { SeasonPlan, Workout } from './plan'
import type { ExercisePreferences } from './preferences'

/*
 * The engine's own inputs. Contexts map their records onto these, so the
 * engine never imports a context and a context can change its tables freely.
 */

export type EnduranceSport = 'running' | 'cycling'

/** How hilly a Goal Event's course is, each a band of climbing per kilometre for its Sport. */
export type CourseType = 'flat' | 'rolling' | 'hilly' | 'mountainous'

/** What strength sessions train: the legs and trunk for running and cycling, or the whole body. */
export type StrengthFocus = 'lower body' | 'full body'

export type PlannedSport = EnduranceSport | 'strength' | 'mobility'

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
  /** The course's total climbing, in metres, which outweighs its type; null or absent when not given. */
  readonly climbingMeters?: number | null
  /** How hilly the course is, the quick answer to its climbing; null or absent when not given. */
  readonly courseType?: CourseType | null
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
  /** Gear out of use, such as a bike in for repair: never a Restriction, never until cleared. */
  | 'gear'
  /** Made by the engine from a Pain Report's Restriction; never sent in an input. */
  | 'pain'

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
  /**
   * Non-medical time off only: the Sports Still Possible on its days, such as
   * running while travelling without a bike. Absent or empty plans nothing.
   */
  readonly stillPossible?: readonly EnduranceSport[]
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

/** How long one of the Athlete's runs or rides took, in whole minutes; a race is left out, since no plan grows from one. */
export interface RecentRun {
  readonly on: Day
  readonly minutes: number
}

/** The pace an Activity held in one band of heart rate, 5 beats a minute wide around `bpm`. */
export interface HeartRatePace {
  readonly bpm: number
  readonly seconds: number
  readonly metersPerSecond: number
}

/** What the engine reads of one Activity to spot a moved Threshold: what measuring found in it. */
export interface MeasuredActivity {
  readonly id: string
  readonly on: Day
  readonly sport: EnduranceSport
  readonly best20MinutePower: number | null
  readonly paceByHeartRate: readonly HeartRatePace[] | null
  /** Set when it carried out a Threshold Test, completed: the average speed and heart rate over its measured 20 minutes, a run's last 20 and a ride's effort, each null where nothing was recorded; a ride's best 20 minutes is its power. Absent for any other Activity. */
  readonly thresholdTest?: {
    readonly metersPerSecond: number | null
    readonly heartRate: number | null
  } | null
}

export interface ThresholdsInput {
  /** The Athlete's today; the engine never reads a clock. */
  readonly today: Day
  /** Each Sport's Thresholds, with the day they were last set at the Provider, or null when it does not say. */
  readonly thresholds: readonly (SportThresholds & {
    readonly setOn: Day | null
  })[]
  /** At least the six weeks up to today; older ones are ignored. */
  readonly activities: readonly MeasuredActivity[]
}

/** What the engine reads of one Activity to forecast a Goal Event: how far and how long, its Training Load and what measuring found in it. */
export interface ForecastActivity {
  readonly on: Day
  readonly sport: EnduranceSport | 'strength' | 'mobility'
  readonly durationSeconds: number
  readonly distanceMeters: number | null
  readonly trainingLoad: number
  readonly best20MinutePower: number | null
  readonly paceByHeartRate: readonly HeartRatePace[] | null
  /** How far it climbed, in metres; null when the device recorded none, as indoors. Absent from an input stored before engine 1.23.0. */
  readonly elevationGainMeters?: number | null
  /** Whether the Athlete raced it: it carried out a Goal Event, or the Provider marks it a race. Absent is not. */
  readonly race?: boolean
  /** How far heart rate drifted over its second half against its first, for the same pace or power, as a share such as 0.03; null or absent when it was not measured. */
  readonly heartRateDrift?: number | null
}

/** One Week of the approved Season Plan, judged once it closed: kept or not. */
export interface JudgedWeek {
  /** Its Monday. */
  readonly weekOf: Day
  readonly kept: boolean
}

export interface ForecastInput {
  /** The Athlete's today; the engine never reads a clock. */
  readonly today: Day
  readonly goalEvent: GoalEvent
  /** Each Sport's Thresholds, with the day they were last set at the Provider, or null when it does not say. */
  readonly thresholds: readonly (SportThresholds & {
    readonly setOn: Day | null
    /** The day a hard Threshold Test last showed it where it is, as fresh as setting it; absent without one. */
    readonly confirmedOn?: Day
  })[]
  /** Up to today, at least the last 18 weeks, for Fitness; efforts count from the last six. */
  readonly activities: readonly ForecastActivity[]
  /** The approved Season Plan, whose Workouts after today take Fitness to the Goal Event; null without one. */
  readonly plan: SeasonPlan | null
  /** How many of the approved Season Plan's Workouts were due in the four weeks before today, and how many were done; null with none due. */
  readonly planFollowed: { readonly due: number; readonly done: number } | null
  /** The Athlete's own weight in kilograms, as the Provider holds it; null or absent when it does not say. */
  readonly weightKilograms?: number | null
  /** The Weeks of the approved Season Plan judged before today, oldest first; absent from an input stored before engine 1.33.0, which judges nothing. */
  readonly judgedWeeks?: readonly JudgedWeek[]
}

/** One set the Athlete lifted, from their strength history: the heaviest recent set of an exercise is enough. */
export interface Lift {
  /** The planned Exercise's key, such as `back-squat` or `hevy:3D0C7C75`; a lift of no planned Exercise is ignored. */
  readonly exercise: string
  readonly kilograms: number
  readonly reps: number
}

export type StrengthHistory = readonly Lift[]

/** Where it hurts, from a closed list: TrainWise asks where, never what it is. */
export type PainArea =
  | 'foot-ankle'
  | 'shin-calf'
  | 'knee'
  | 'thigh'
  | 'hip'
  | 'back'
  | 'upper-body'
  | 'chest'

export type PainSeverity = 'mild' | 'moderate' | 'severe'

/** What the Athlete said hurts, in their own closed choices, never a diagnosis. */
export interface PainReport {
  readonly id: string
  /** The Athlete's own day they reported it. */
  readonly reportedOn: Day
  readonly area: PainArea
  readonly severity: PainSeverity
  /** Whether it changes how they move, such as a limp. */
  readonly changesMovement: boolean
}

/** What the Athlete did in the four weeks before time off, races left out of the longest. */
export interface BeforeTimeOff {
  readonly weeklyLoads: readonly number[]
  readonly longestRun: number
  readonly longestRide: number
}

export interface PlanInput {
  /** The first day Workouts may be planned on, usually today; the engine never reads a clock. */
  readonly startsOn: Day
  readonly goalEvents: readonly GoalEvent[]
  readonly availability: Availability
  readonly interruptions: readonly Interruption[]
  readonly thresholds: readonly SportThresholds[]
  /** At least the four weeks before `startsOn`; older ones are ignored. */
  readonly recentActivities: readonly RecentActivity[]
  /**
   * Every run of at least the 30 days before `startsOn`, which how long the
   * plan's runs may be grows from; empty without one. Absent, as in an input
   * stored before engine 1.36.0, plans runs as that engine did.
   */
  readonly recentRuns?: readonly RecentRun[]
  /** Every ride of the same days, which the long ride starts from; absent, as in an input stored before engine 1.37.0, plans rides as that engine did. */
  readonly recentRides?: readonly RecentRun[]
  /** The training before time off the plan starts in or returns from; absent with none, or as in an input stored before engine 1.38.0, starts from the weeks before the plan. */
  readonly beforeTimeOff?: BeforeTimeOff
  /** What the Athlete lifted, to set each exercise's weight; absent or empty plans two reps in reserve instead. */
  readonly strengthHistory?: StrengthHistory
  /**
   * The Athlete's Chosen Sports. Absent for one who never chose, whose
   * endurance Sports come from their Goal Events and recent Activities, and
   * who gets strength whenever they can get to a gym.
   */
  readonly sports?: readonly PlannedSport[]
  /** The exercises of their Hevy list the Athlete likes and avoids, only while Hevy is connected; absent with none, as in an input stored before engine 1.31.0. */
  readonly exercisePreferences?: ExercisePreferences
  /** What the Athlete's strength sessions train; absent, as in an input stored before engine 1.22.0, is lower body. */
  readonly strengthFocus?: StrengthFocus
  /** The Athlete's recent Pain Reports; absent from an input stored before engine 1.6.0. */
  readonly painReports?: readonly PainReport[]
  /**
   * How many loading Weeks in a row the Season Plan in force held right
   * before the Week of `startsOn`, from `loadingWeeksUpTo`, so a Draft made
   * mid-season continues their rhythm; absent is none, as in a first plan.
   */
  readonly loadingWeeksBefore?: number
}

/** A measure of Wellness Readiness reads; two kinds of HRV are two measures, never compared. */
export type WellnessMeasure =
  | 'sleep duration'
  | 'resting heart rate'
  | 'hrv rmssd'
  | 'hrv sdnn'

/** One measure of one day of the Athlete's Wellness, as the wellness context keeps it. */
export interface WellnessReading {
  /** The Athlete's local date; a night's sleep is the morning they woke on. */
  readonly day: Day
  readonly measure: WellnessMeasure
  /** Seconds for sleep, beats per minute for a resting heart rate, milliseconds for HRV. */
  readonly value: number
  readonly provider: string
  /** False for a value no body produces, which Readiness leaves out. */
  readonly plausible: boolean
}

export interface ReadinessInput {
  /** The Athlete's today; the engine never reads a clock. */
  readonly today: Day
  /** At least the 42 days before today and today itself; older ones are ignored. */
  readonly wellness: readonly WellnessReading[]
  /** Form at the end of each of at least the 43 days before today, from `formBetween`; none before the first Activity. */
  readonly form: readonly DayOfForm[]
  /** The Athlete's answers to today's Check-in; absent from an input stored before engine 1.15.0. */
  readonly checkIn?: readonly CheckInAnswered[]
}

/** What a Check-in may ask, each about how the Athlete feels today. */
export type CheckInQuestion =
  | 'energy'
  | 'soreness'
  | 'motivation'
  | 'perceived-readiness'

/**
 * An answer, set against how the Athlete usually feels; soreness may also
 * hurt, which goes to the pain rule as a Pain Report.
 */
export type CheckInAnswer = 'worse' | 'usual' | 'better' | 'it-hurts'

export interface CheckInAnswered {
  readonly question: CheckInQuestion
  readonly answer: CheckInAnswer
}

/** What deciding whether to ask a Check-in reads of today. */
export interface CheckInInput {
  /** What today's Readiness is judged from, before any answer. */
  readonly readiness: ReadinessInput
  /** Today's Workouts, of the approved Season Plan; none on a rest day. */
  readonly workouts: readonly { readonly kind: Workout['kind'] }[]
  readonly interruptions: readonly Interruption[]
  readonly painReports: readonly PainReport[]
}
