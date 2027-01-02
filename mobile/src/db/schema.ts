import type {
  Entitlement,
  ExerciseEdit,
  ExerciseMarkKind,
  ListedExercise,
  CoachCard,
  ActivityExercise,
  ActivityMatch,
  ActivityQuestion,
  CheckIn,
  ChosenSport,
  CoachOutcome,
  ForecastReason,
  ForecastWeek,
  FuellingStep,
  CourseType,
  GoalEventSport,
  BestEffort,
  HeartRatePace,
  Insight,
  InputChange,
  Interruption,
  InterruptionType,
  LimiterJudgement,
  Pacing,
  PainArea,
  PainSeverity,
  PhaseForecast,
  PhoneMeasure,
  PlannedExercise,
  PowerCurvePoint,
  PlannedPhase,
  PlannedReason,
  PlannedStep,
  PlannedTradeOff,
  PreferredDay,
  Priority,
  RaceWeek,
  ReadinessPart,
  ReportPain,
  Restriction,
  StillPossibleSport,
  ResultRange,
  Sport,
  StepTargets,
  StrengthFocus,
  Target,
  ThresholdEvidence,
  ThresholdSport,
  Weekday,
  WeeklyReview,
  WellnessDay,
  WorkoutChange,
  WorkoutOption,
  Zone,
  ZoneChange,
  ZoneTime,
} from '@repo/contracts'
import { sql } from 'drizzle-orm'

import type { NoticeKind } from '../notifications/notice'
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core'

/**
 * How a turn with the Coach ended, as the phone keeps it: a `CoachOutcome`,
 * or why the phone has no answer, each of which Try again can mend.
 */
/** How the Athlete answered a Pain Report the Coach drafted, on this phone: Not now, or the answers it sent, which another phone may have beaten. */
export type PainDraftAnswer =
  | 'declined'
  | {
      readonly sent: Pick<ReportPain, 'area' | 'severity' | 'changesMovement'>
    }

/** How the Athlete answered time off the Coach drafted: Not now, or added, with the Draft of their plan it asked for. */
export type TimeOffDraftAnswer =
  | 'declined'
  | { readonly added: { readonly draftId: string } }

export type CoachTurnOutcome =
  | CoachOutcome
  /** The Athlete stopped the Coach before it finished. */
  | 'stopped'
  /** The phone lost the answer, such as with no signal, or the app closed while it streamed. */
  | 'dropped'
  /** An earlier request still answers it, longer than the phone waits. */
  | 'still answering'
  /** The API asked the phone to slow down. */
  | 'rate limited'
  /** The API no longer accepts the person's session. */
  | 'signed out'
  /** TrainWise holds no agreement to the Coach, so nothing went to Anthropic. */
  | 'coach off'
  /** The Athlete has no access, mostly since their subscription ended, so nothing went to Anthropic. */
  | 'subscription ended'

const activityColumns = () => ({
  id: text('id').primaryKey(),
  sport: text('sport').$type<Sport>().notNull(),
  name: text('name').notNull(),
  startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
  durationSeconds: integer('duration_seconds').notNull(),
  distanceMeters: real('distance_meters'),
  /** Null only when an older API sent none, so Fitness and Fatigue count it as unknown. */
  trainingLoad: real('training_load'),
  averageHeartRate: real('average_heart_rate'),
  averagePower: real('average_power'),
  /** The Workout it carried out, matched or named in the Athlete's answer; null when it carried out none. */
  workoutId: text('workout_id'),
  /** What it matched, or the Athlete's answer; null on a day no approved Season Plan covers. */
  match: text('match', { mode: 'json' }).$type<PhoneMatch>(),
  elevationGainMeters: real('elevation_gain_meters'),
  /** Such as `intervals.icu`; null for one no Provider sent. */
  provider: text('provider'),
  deviceName: text('device_name'),
  best20MinutePower: real('best_20_minute_power'),
  paceByHeartRate: text('pace_by_heart_rate', { mode: 'json' }).$type<
    readonly HeartRatePace[]
  >(),
  /** A run's or ride's time in each Zone, lowest first; empty when none was recorded, null until TrainWise has asked. */
  timeInZones: text('time_in_zones', { mode: 'json' }).$type<
    readonly ZoneTime[]
  >(),
  /** A run's fastest time over each distance it covered, shortest first; null until measured. */
  bestEfforts: text('best_efforts', { mode: 'json' }).$type<
    readonly BestEffort[]
  >(),
  /** A ride's most power for each duration it lasted, shortest first; null without power or until measured. */
  powerCurve: text('power_curve', { mode: 'json' }).$type<
    readonly PowerCurvePoint[]
  >(),
  /** A strength session's Exercises as done, each with its sets; null when its Provider sent none. */
  exercises: text('exercises', { mode: 'json' }).$type<
    readonly ActivityExercise[]
  >(),
  /** How hard the Athlete said it felt, 1 to 10. */
  effort: integer('effort'),
  /** The athlete hid all its efforts from their bests, such as for a GPS glitch. */
  bestsHidden: integer('bests_hidden', { mode: 'boolean' })
    .notNull()
    .default(false),
  /** The distances in metres, or durations in seconds, of the efforts the athlete hid one by one. */
  hiddenEfforts: text('hidden_efforts', { mode: 'json' })
    .$type<readonly number[]>()
    .notNull()
    .default(sql`'[]'`),
  /** The question TrainWise asks about how it departed from its Workout, with the Athlete's answer; null when it asks none. */
  question: text('question', { mode: 'json' }).$type<ActivityQuestion>(),
})

/**
 * A Match as the phone keeps it: TrainWise's, or the Athlete's answer saved
 * on this phone, whose comparison waits for the next Update.
 */
export type PhoneMatch =
  | ActivityMatch
  | {
      readonly status: 'replaced'
      readonly workoutId: string
      readonly comparison: null
    }

/** The Activities screens show: what TrainWise confirmed, with the Athlete's unsent changes on top. */
export const activities = sqliteTable(
  'activities',
  activityColumns(),
  // Screens list Activities newest first.
  (table) => [index('activities_started_at').on(table.startedAt)]
)

/** The Activities as TrainWise last confirmed them, from Updates, which `activities` is rebuilt from. */
export const confirmedActivities = sqliteTable(
  'confirmed_activities',
  activityColumns()
)

const goalEventColumns = () => ({
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** The day it is held, as YYYY-MM-DD where it is held, so it orders as text. */
  date: text('date').notNull(),
  sport: text('sport').$type<GoalEventSport>().notNull(),
  distanceMeters: integer('distance_meters').notNull(),
  /** The course's total climbing, which outweighs its type; null while not given. */
  climbingMeters: integer('climbing_meters'),
  /** How hilly the course is; null while not given. */
  courseType: text('course_type').$type<CourseType>(),
  priority: text('priority').$type<Priority>().notNull(),
  /** Null when the minimum Target is simply finishing. */
  minimumTargetSeconds: integer('minimum_target_seconds'),
  /** Null when there is no stretch Target. */
  stretchTargetSeconds: integer('stretch_target_seconds'),
})

/** The Goal Events screens show: what TrainWise confirmed, with the Athlete's unsent changes on top. */
export const goalEvents = sqliteTable(
  'goal_events',
  goalEventColumns(),
  // Screens list Goal Events soonest first.
  (table) => [index('goal_events_date').on(table.date)]
)

/** The Goal Events as TrainWise last confirmed them, from Updates, which `goal_events` is rebuilt from. */
export const confirmedGoalEvents = sqliteTable(
  'confirmed_goal_events',
  goalEventColumns()
)

/** How far the phone's last Update got, in a single row. */
export const updateState = sqliteTable(
  'update_state',
  {
    id: integer('id').primaryKey(),
    /** The cursor of the last page the phone stored, or null before the first. */
    cursor: text('cursor'),
    /** When the phone last caught up with every change, or null if it never has. */
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }),
    /** Why the last Update failed, or null when it worked. */
    failure: text('failure', {
      enum: [
        'not configured',
        'offline',
        'unreachable',
        'signed out',
        'rate limited',
        'rejected',
        'failed',
        // The page came, but the phone could not store it.
        'not stored',
      ],
    }),
    /** When this month's limit on the Coach was last raised for the Athlete, or null when it was not. */
    coachLimitRaisedAt: integer('coach_limit_raised_at', {
      mode: 'timestamp_ms',
    }),
  },
  (table) => [check('update_state_one_row', sql`${table.id} = 1`)]
)

/**
 * The outbox: Commands the Athlete made on this phone, in the order they made
 * them, until TrainWise answers. An accepted one stays until an Update brings
 * its result; a refused one stays, with its reason, until the Athlete has
 * seen it.
 */
export const outbox = sqliteTable('outbox', {
  // The order the phone sends them in, which a UUIDv7 alone does not fix within a millisecond.
  position: integer('position').primaryKey({ autoIncrement: true }),
  id: text('id').notNull().unique(),
  name: text('name').notNull(),
  payload: text('payload', { mode: 'json' }).$type<unknown>().notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  status: text('status', { enum: ['waiting', 'accepted', 'refused'] })
    .notNull()
    .default('waiting'),
  reason: text('reason'),
  message: text('message'),
  /** Sends that failed while this Command was first in line, not counting having no signal. */
  failures: integer('failures').notNull().default(0),
})

/**
 * The last answer TrainWise gave about the Athlete's Connection to
 * Intervals.icu, in a single row, so Home can still say it with no signal.
 */
export const intervalsConnection = sqliteTable(
  'intervals_connection',
  {
    id: integer('id').primaryKey(),
    status: text('status', {
      enum: ['connected', 'lost', 'not connected'],
    }).notNull(),
  },
  (table) => [check('intervals_connection_one_row', sql`${table.id} = 1`)]
)

/**
 * The Import of the Athlete's history from Intervals.icu, as the last Update
 * saw it, in a single row; none when there is no Import.
 */
export const importProgress = sqliteTable(
  'import_progress',
  {
    id: integer('id').primaryKey(),
    status: text('status', { enum: ['running', 'done', 'failed'] }).notNull(),
    /** How many Activities it has brought in so far. */
    activities: integer('activities').notNull(),
    startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
    finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
  },
  (table) => [check('import_progress_one_row', sql`${table.id} = 1`)]
)

/** The Athlete's Thresholds and Zones for one Sport, exactly as the API sent them; read only. */
export const sportThresholds = sqliteTable('sport_thresholds', {
  sport: text('sport').$type<ThresholdSport>().primaryKey(),
  /** Metres per second, as Intervals.icu keeps it. */
  thresholdPace: real('threshold_pace'),
  thresholdPower: integer('threshold_power'),
  thresholdHeartRate: integer('threshold_heart_rate'),
  maxHeartRate: integer('max_heart_rate'),
  paceZones: text('pace_zones', { mode: 'json' }).$type<Zone[]>().notNull(),
  powerZones: text('power_zones', { mode: 'json' }).$type<Zone[]>().notNull(),
  heartRateZones: text('heart_rate_zones', { mode: 'json' })
    .$type<Zone[]>()
    .notNull(),
  setAt: integer('set_at', { mode: 'timestamp_ms' }),
})

/** How the Athlete's Thresholds moved, a row per change, as the last Update that carried them said; read only, and replaced whole. */
export const thresholdHistory = sqliteTable('threshold_history', {
  id: integer('id').primaryKey(),
  sport: text('sport').$type<ThresholdSport>().notNull(),
  /** `pace` in metres per second, `power` in watts or `heart rate` in beats per minute; a newer word the app cannot show is kept and left out. */
  measure: text('measure').notNull(),
  value: real('value').notNull(),
  setAt: integer('set_at', { mode: 'timestamp_ms' }).notNull(),
})

/** What the Athlete Profile holds beyond a Sport, in a single row; none until the first Thresholds arrive. */
export const athleteProfile = sqliteTable(
  'athlete_profile',
  {
    id: integer('id').primaryKey(),
    restingHeartRate: integer('resting_heart_rate'),
    /** When TrainWise last copied the Thresholds from Intervals.icu. */
    thresholdsMirroredAt: integer('thresholds_mirrored_at', {
      mode: 'timestamp_ms',
    }).notNull(),
  },
  (table) => [check('athlete_profile_one_row', sql`${table.id} = 1`)]
)

const availabilityColumns = () => ({
  id: integer('id').primaryKey(),
  hoursPerWeek: real('hours_per_week').notNull(),
  preferredDays: text('preferred_days', { mode: 'json' })
    .$type<PreferredDay[]>()
    .notNull(),
  doubleDays: text('double_days', { mode: 'json' })
    .$type<Weekday[]>()
    .notNull(),
  gymAccess: integer('gym_access', { mode: 'boolean' }).notNull(),
})

/** When and how much the Athlete can usually train, in a single row, with their unsent change on top. */
export const availability = sqliteTable(
  'availability',
  availabilityColumns(),
  (table) => [check('availability_one_row', sql`${table.id} = 1`)]
)

/** The Availability as TrainWise last confirmed it, which `availability` is rebuilt from. */
export const confirmedAvailability = sqliteTable(
  'confirmed_availability',
  availabilityColumns(),
  (table) => [check('confirmed_availability_one_row', sql`${table.id} = 1`)]
)

const chosenSportsColumns = () => ({
  id: integer('id').primaryKey(),
  sports: text('sports', { mode: 'json' }).$type<ChosenSport[]>().notNull(),
  // Lower body for a row from before the Strength Focus, as TrainWise holds it.
  strengthFocus: text('strength_focus')
    .$type<StrengthFocus>()
    .notNull()
    .default('lower body'),
})

/** The Sports the Athlete chose to train, in a single row, with their unsent change on top. */
export const chosenSports = sqliteTable(
  'chosen_sports',
  chosenSportsColumns(),
  (table) => [check('chosen_sports_one_row', sql`${table.id} = 1`)]
)

/** The Chosen Sports as TrainWise last confirmed them, which `chosen_sports` is rebuilt from. */
export const confirmedChosenSports = sqliteTable(
  'confirmed_chosen_sports',
  chosenSportsColumns(),
  (table) => [check('confirmed_chosen_sports_one_row', sql`${table.id} = 1`)]
)

const coachSettingsColumns = () => ({
  id: integer('id').primaryKey(),
  notifyProposals: integer('notify_proposals', { mode: 'boolean' }).notNull(),
  notifyQuestions: integer('notify_questions', { mode: 'boolean' }).notNull(),
  notifyCheckIns: integer('notify_check_ins', { mode: 'boolean' })
    .notNull()
    .default(true),
  notifyInsights: integer('notify_insights', { mode: 'boolean' })
    .notNull()
    .default(true),
  notifyWeeklyReview: integer('notify_weekly_review', { mode: 'boolean' })
    .notNull()
    .default(true),
  notifyWorkoutReviews: integer('notify_workout_reviews', { mode: 'boolean' })
    .notNull()
    .default(true),
  dailyReminder: integer('daily_reminder', { mode: 'boolean' }).notNull(),
  reminderAt: text('reminder_at').notNull(),
  quietHours: integer('quiet_hours', { mode: 'boolean' }).notNull(),
  quietFrom: text('quiet_from').notNull(),
  quietUntil: text('quiet_until').notNull(),
  lookAtActivities: integer('look_at_activities', {
    mode: 'boolean',
  }).notNull(),
  prepareProposals: integer('prepare_proposals', { mode: 'boolean' }).notNull(),
})

/** The Athlete's Coach Settings in a single row, with their unsent change on top; none until they first change one. */
export const coachSettings = sqliteTable(
  'coach_settings',
  coachSettingsColumns(),
  (table) => [check('coach_settings_one_row', sql`${table.id} = 1`)]
)

/** The Coach Settings as TrainWise last confirmed them, which `coach_settings` is rebuilt from. */
export const confirmedCoachSettings = sqliteTable(
  'confirmed_coach_settings',
  coachSettingsColumns(),
  (table) => [check('confirmed_coach_settings_one_row', sql`${table.id} = 1`)]
)

// Each answer and the version of the words it was given to; null until the Athlete answered.
const consentColumns = () => ({
  id: integer('id').primaryKey(),
  // Health data is only ever agreed, so its wording alone says it was.
  healthDataWording: integer('health_data_wording'),
  coachAgreed: integer('coach_agreed', { mode: 'boolean' }),
  coachWording: integer('coach_wording'),
  appUseAgreed: integer('app_use_agreed', { mode: 'boolean' }),
  appUseWording: integer('app_use_wording'),
})

/** What the Athlete agreed to, in a single row, with their unsent answer on top; none until an Update or an answer brought one. */
export const consents = sqliteTable('consents', consentColumns(), (table) => [
  check('consents_one_row', sql`${table.id} = 1`),
])

/** The answers as TrainWise last confirmed them, which `consents` is rebuilt from; product events wait for these. */
export const confirmedConsents = sqliteTable(
  'confirmed_consents',
  consentColumns(),
  (table) => [check('confirmed_consents_one_row', sql`${table.id} = 1`)]
)

// Only type, dates, restriction and what is still possible: an illness, injury or surgery is health data.
const interruptionColumns = () => ({
  id: text('id').primaryKey(),
  type: text('type').$type<InterruptionType>().notNull(),
  /** Calendar days, YYYY-MM-DD, which compare as text. */
  startsOn: text('starts_on').notNull(),
  /** Null while it runs until cleared. */
  endsOn: text('ends_on'),
  restriction: text('restriction').$type<Restriction>(),
  /** A busy period only: whether training eases back in once it ends. */
  easeBack: integer('ease_back', { mode: 'boolean' }).notNull().default(false),
  /** Not medical only: the Sports Still Possible on its days; empty plans nothing. */
  stillPossible: text('still_possible', { mode: 'json' })
    .$type<StillPossibleSport[]>()
    .notNull()
    .default(sql`'[]'`),
})

/** The Athlete's time off, Interruptions in code, with their unsent changes on top. */
export const interruptions = sqliteTable('interruptions', interruptionColumns())

/** The Interruptions as TrainWise last confirmed them, which `interruptions` is rebuilt from. */
export const confirmedInterruptions = sqliteTable(
  'confirmed_interruptions',
  interruptionColumns()
)

const seasonPlanColumns = () => ({
  id: text('id').primaryKey(),
  /** The Version that was current when this one was drafted, or null when none was. */
  basedOnId: text('based_on_id'),
  draftedAt: integer('drafted_at', { mode: 'timestamp_ms' }).notNull(),
  /** True for the current Season Plan, false for the Draft waiting for approval. */
  approved: integer('approved', { mode: 'boolean' }).notNull(),
  /** When TrainWise recorded the approval; null for a Draft, or one approved on this phone and not yet confirmed. */
  approvedAt: integer('approved_at', { mode: 'timestamp_ms' }),
  /** Its first day, YYYY-MM-DD. */
  startsOn: text('starts_on').notNull(),
  phases: text('phases', { mode: 'json' }).$type<PlannedPhase[]>().notNull(),
  /** Each distinct list of exercises its strength Workouts name by `exerciseList`. */
  exerciseLists: text('exercise_lists', { mode: 'json' })
    .$type<PlannedExercise[][]>()
    .notNull()
    .default(sql`'[]'`),
  /** Each distinct step its runs and rides name by place in their `steps`. */
  steps: text('steps', { mode: 'json' })
    .$type<PlannedStep[]>()
    .notNull()
    .default(sql`'[]'`),
  /** Each distinct set of bands its steps ask for, once; a step names its own when they are not the first for its Sport and intensity. */
  targets: text('targets', { mode: 'json' })
    .$type<StepTargets[]>()
    .notNull()
    .default(sql`'[]'`),
  /** Each distinct reason its Workouts name by place in their `reasons`; null for a Version held from before the phone kept them, which the next Update sends again. */
  reasons: text('reasons', { mode: 'json' }).$type<PlannedReason[]>(),
  /** What the season gives up and why, which a Draft shows before approval. */
  tradeOffs: text('trade_offs', { mode: 'json' })
    .$type<PlannedTradeOff[]>()
    .notNull()
    .default(sql`'[]'`),
  /** For a Draft: what the Athlete changed since the plan it was drafted on, which its card names. */
  changes: text('changes', { mode: 'json' })
    .$type<InputChange[]>()
    .notNull()
    .default(sql`'[]'`),
  /** Which shape of a Version TrainWise sent it in; null for one held from before formats or sent by an older API, which the next Update sends again. */
  format: integer('format'),
})

/** The current Season Plan and the Draft waiting, at most one of each, with the Athlete's unsent approval on top. */
export const seasonPlanVersions = sqliteTable(
  'season_plan_versions',
  seasonPlanColumns()
)

/** The Season Plan and Draft as TrainWise last confirmed them, which `season_plan_versions` is rebuilt from. */
export const confirmedSeasonPlanVersions = sqliteTable(
  'confirmed_season_plan_versions',
  seasonPlanColumns()
)

// One row at most: the Draft the Athlete declined, and what their plan leaves out since.
const notPlannedColumns = () => ({
  draftId: text('draft_id').primaryKey(),
  declinedAt: integer('declined_at', { mode: 'timestamp_ms' }).notNull(),
  changes: text('changes', { mode: 'json' }).$type<InputChange[]>().notNull(),
})

/** What the plan leaves out after the Athlete declined a Draft, with their unsent decline on top; none while nothing is. */
export const notPlanned = sqliteTable('not_planned', notPlannedColumns())

/** What the plan leaves out as TrainWise last confirmed it, which `not_planned` is rebuilt from. */
export const confirmedNotPlanned = sqliteTable(
  'confirmed_not_planned',
  notPlannedColumns()
)

/**
 * Where each Workout sent to Intervals.icu stands, by the Workout's ID, as
 * the last Update said; read only, since no Command changes it.
 */
export const workoutDeliveries = sqliteTable('workout_deliveries', {
  workoutId: text('workout_id').primaryKey(),
  /** YYYY-MM-DD. */
  date: text('date').notNull(),
  /** `sending`, `sent` or `failed`, or a word a newer API added. */
  status: text('status').notNull(),
  /** Why it failed, null unless it did. */
  failure: text('failure'),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

/** The checked ways to change each Workout, from today to the end of next Week, as the last Update that carried them said; read only. */
export const workoutOptions = sqliteTable('workout_options', {
  workoutId: text('workout_id').primaryKey(),
  /** Those offered and those left out, each with the rules it would break. */
  options: text('options', { mode: 'json' }).$type<WorkoutOption[]>().notNull(),
  /** When the Update that brought them finished, so the app can say how fresh the checks are. */
  checkedAt: integer('checked_at', { mode: 'timestamp_ms' }).notNull(),
})

/**
 * The Athlete's Exercise List from Hevy, in one row, as the last Update that
 * carried it said; read only, so a swap and its search work without signal.
 */
export const exerciseList = sqliteTable(
  'exercise_list',
  {
    id: integer('id').primaryKey(),
    /** When TrainWise read it from Hevy, which the next Update names so an unchanged list is not sent again. */
    readAt: text('read_at').notNull(),
    exercises: text('exercises', { mode: 'json' })
      .$type<ListedExercise[]>()
      .notNull(),
  },
  (table) => [check('exercise_list_one_row', sql`${table.id} = 1`)]
)

const exerciseChangeColumns = () => ({
  workoutId: text('workout_id').primaryKey(),
  /** The planned exercises it was made from, as `back-squat:3x6` joined by commas; it applies only while the Workout still holds them. */
  base: text('base').notNull(),
  /** Each exercise in the order the Athlete wants, as they changed it. */
  edits: text('edits', { mode: 'json' }).$type<ExerciseEdit[]>().notNull(),
  /** The exercises the Workout now holds, as TrainWise sizes them. */
  changed: text('changed', { mode: 'json' })
    .$type<PlannedExercise[]>()
    .notNull(),
  trainingLoad: real('training_load').notNull(),
  changedAt: integer('changed_at', { mode: 'timestamp_ms' }).notNull(),
})

/** The Athlete's own changes to strength Workouts, with their unsent ones on top. */
export const exerciseChanges = sqliteTable(
  'exercise_changes',
  exerciseChangeColumns()
)

/** The Athlete's own changes as TrainWise last confirmed them, which `exercise_changes` is rebuilt from. */
export const confirmedExerciseChanges = sqliteTable(
  'confirmed_exercise_changes',
  exerciseChangeColumns()
)

const exerciseMarkColumns = () => ({
  hevyTemplateId: text('hevy_template_id').primaryKey(),
  mark: text('mark').$type<ExerciseMarkKind>().notNull(),
  /** As the Exercise List had it when marked, so the mark still reads after Hevy renames or drops it. */
  title: text('title').notNull(),
  primaryMuscleGroup: text('primary_muscle_group').notNull(),
  equipment: text('equipment').notNull(),
  markedAt: integer('marked_at', { mode: 'timestamp_ms' }).notNull(),
})

/** The exercises the Athlete likes and avoids, with their unsent marks on top. */
export const exerciseMarks = sqliteTable(
  'exercise_marks',
  exerciseMarkColumns()
)

/** The Athlete's marks as TrainWise last confirmed them, which `exercise_marks` is rebuilt from. */
export const confirmedExerciseMarks = sqliteTable(
  'confirmed_exercise_marks',
  exerciseMarkColumns()
)

/** The current Season Plan's Missed Workouts, by ID, as the last Update said; read only. */
export const missedWorkouts = sqliteTable('missed_workouts', {
  workoutId: text('workout_id').primaryKey(),
  /** YYYY-MM-DD. */
  date: text('date').notNull(),
  /** How TrainWise answered it without a Proposal, such as `skipped`, as the engine's reason codes; empty while it waits. */
  reasons: text('reasons', { mode: 'json' })
    .$type<PlannedReason[]>()
    .notNull()
    .default(sql`'[]'`),
})

const proposalColumns = () => ({
  id: text('id').primaryKey(),
  /** The Version it was drafted against, the current Season Plan while it waits. */
  seasonPlanId: text('season_plan_id').notNull(),
  draftedAt: integer('drafted_at', { mode: 'timestamp_ms' }).notNull(),
  /** Why it is proposed, as the engine's reason codes. */
  reasons: text('reasons', { mode: 'json' })
    .$type<PlannedTradeOff[]>()
    .notNull(),
  /** Each Workout before, by its ID, and after, as the plan will hold it. */
  changes: text('changes', { mode: 'json' }).$type<WorkoutChange[]>().notNull(),
  exerciseLists: text('exercise_lists', { mode: 'json' })
    .$type<PlannedExercise[][]>()
    .notNull(),
  steps: text('steps', { mode: 'json' }).$type<PlannedStep[]>().notNull(),
  targets: text('targets', { mode: 'json' }).$type<StepTargets[]>().notNull(),
  /** Each distinct reason its Workouts give, which their `reasons` are places in; null from an older API. */
  workoutReasons: text('workout_reasons', { mode: 'json' }).$type<
    PlannedReason[]
  >(),
  /** `approved` or `declined` on this phone and not yet confirmed; null while it waits. */
  answer: text('answer').$type<'approved' | 'declined'>(),
})

/** The Proposals waiting for the Athlete, with their unsent answers on top. */
export const proposals = sqliteTable('proposals', proposalColumns())

/** The Proposals as TrainWise last sent them, which `proposals` is rebuilt from. */
export const confirmedProposals = sqliteTable(
  'confirmed_proposals',
  proposalColumns()
)

const thresholdProposalColumns = () => ({
  id: text('id').primaryKey(),
  sport: text('sport').$type<ThresholdSport>().notNull(),
  /** `power`, in watts, `pace`, in metres per second, or `heart rate`, in beats per minute; a newer word the app cannot show is kept and left out. */
  measure: text('measure').notNull(),
  /** Null for a first Threshold. */
  current: real('current'),
  proposed: real('proposed').notNull(),
  /** `moderate` or `high`, or a newer word. */
  confidence: text('confidence').notNull(),
  /** The Activities that show it, newest first. */
  evidence: text('evidence', { mode: 'json' })
    .$type<ThresholdEvidence[]>()
    .notNull(),
  zones: text('zones', { mode: 'json' }).$type<ZoneChange[]>().notNull(),
  workoutIds: text('workout_ids', { mode: 'json' }).$type<string[]>().notNull(),
  /** Where the Athlete changes it, such as `intervals.icu`. */
  provider: text('provider').notNull(),
  /** `approved` or `declined` on this phone and not yet confirmed; null while it waits. */
  answer: text('answer').$type<'approved' | 'declined'>(),
})

/** The Threshold Proposals waiting for the Athlete, with their unsent answers on top. */
export const thresholdProposals = sqliteTable(
  'threshold_proposals',
  thresholdProposalColumns()
)

/** The Threshold Proposals as TrainWise last sent them, which `threshold_proposals` is rebuilt from. */
export const confirmedThresholdProposals = sqliteTable(
  'confirmed_threshold_proposals',
  thresholdProposalColumns()
)

/**
 * A Threshold Proposal the Athlete approved on this phone, kept so the app
 * reminds them to set it at the Provider: TrainWise stops sending an answered
 * Proposal, and the new value arrives only once they set it there. Only the
 * phone writes it, so it is neither replayed nor confirmed.
 */
export const thresholdReminders = sqliteTable('threshold_reminders', {
  proposalId: text('proposal_id').primaryKey(),
  /** The `approveThresholdProposal` Command, so a refused one shows no reminder. */
  commandId: text('command_id').notNull(),
  sport: text('sport').$type<ThresholdSport>().notNull(),
  measure: text('measure').notNull(),
  /** Null for a first Threshold. */
  current: real('current'),
  proposed: real('proposed').notNull(),
  provider: text('provider').notNull(),
  approvedAt: integer('approved_at', { mode: 'timestamp_ms' }).notNull(),
})
const painReportColumns = () => ({
  id: text('id').primaryKey(),
  /** The Athlete's own day, YYYY-MM-DD. */
  reportedOn: text('reported_on').notNull(),
  area: text('area').$type<PainArea>().notNull(),
  severity: text('severity').$type<PainSeverity>().notNull(),
  changesMovement: integer('changes_movement', { mode: 'boolean' }).notNull(),
})

/** The last four weeks of Pain Reports, with unsent ones on top, so new pain is answered with the stricter rule of any still running. */
export const painReports = sqliteTable('pain_reports', painReportColumns())

/** The Pain Reports as TrainWise last sent them, which `painReports` is rebuilt from. */
export const confirmedPainReports = sqliteTable(
  'confirmed_pain_reports',
  painReportColumns()
)

/**
 * Each thing the Athlete has been told of, such as a Proposal: by a
 * Notification, or by having the app open as it arrived. Kept so nothing
 * notifies twice; only the phone writes it, so it is neither replayed nor confirmed.
 */
export const toldNotices = sqliteTable(
  'told_notices',
  {
    kind: text('kind').$type<NoticeKind>().notNull(),
    id: text('id').notNull(),
    /** The Notification posted for it, so it is taken away once what it told of is gone; null when the app was open. */
    notificationId: text('notification_id'),
  },
  (table) => [primaryKey({ columns: [table.kind, table.id] })]
)

/**
 * Each message to the Coach and its answer: settled ones as TrainWise sent
 * them, and the one being answered as it streams in, so a Conversation opens
 * with no signal. Only the phone and Updates write it, and an Update's copy
 * replaces the phone's by ID; no Command changes it.
 */
export const coachTurns = sqliteTable(
  'coach_turns',
  {
    /** The message's ID, made on the phone. */
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').notNull(),
    askedAt: integer('asked_at', { mode: 'timestamp_ms' }).notNull(),
    question: text('question').notNull(),
    answer: text('answer').notNull().default(''),
    /**
     * How it ended, a `CoachTurnOutcome`; null while it is being answered,
     * or once the app closed part-way, which the screens show as dropped.
     */
    outcome: text('outcome').$type<CoachTurnOutcome>(),
    /** The tools the Coach called, in order, as TrainWise names them. */
    tools: text('tools', { mode: 'json' }).$type<string[]>().notNull(),
    proposalIds: text('proposal_ids', { mode: 'json' })
      .$type<string[]>()
      .notNull(),
    /** The Pain Reports the Coach drafted, kept only once the Athlete confirms one with `reportPain` and its ID. */
    painDrafts: text('pain_drafts', { mode: 'json' })
      .$type<ReportPain[]>()
      .notNull()
      .default([]),
    /** How the Athlete answered each draft on this phone, by its ID; only the phone writes it. */
    painAnswers: text('pain_answers', { mode: 'json' })
      .$type<Record<string, PainDraftAnswer>>()
      .notNull()
      .default({}),
    /** The time off the Coach drafted, kept only once the Athlete adds it with `addInterruption` and its ID. */
    timeOffDrafts: text('time_off_drafts', { mode: 'json' })
      .$type<Interruption[]>()
      .notNull()
      .default([]),
    /** How the Athlete answered each time off drafted, by its ID; only the phone writes it. */
    timeOffAnswers: text('time_off_answers', { mode: 'json' })
      .$type<Record<string, TimeOffDraftAnswer>>()
      .notNull()
      .default({}),
    /** The card the Coach showed beside its answer, as it was then; null for none. */
    card: text('card', { mode: 'json' }).$type<CoachCard>(),
    /** For `over cap`, the day the Coach answers again, YYYY-MM-DD; only the stream says it. */
    resumesOn: text('resumes_on'),
    /** The Insight the Coach looked into on its own, unasked, when TrainWise rather than the Athlete asked; null for their own message. */
    insightId: text('insight_id'),
    /** The Activity whose Workout Review this is, or adds to after a rating, written unasked; null for any other turn. */
    activityId: text('activity_id'),
  },
  (table) => [
    index('coach_turns_conversation').on(table.conversationId, table.askedAt),
  ]
)

/**
 * Each A or B Goal Event's Race Week, from 7 days before it to the day
 * itself, as the last Update that carried them said; read only.
 */
export const raceWeeks = sqliteTable('race_weeks', {
  goalEventId: text('goal_event_id').primaryKey(),
  /** The Goal Event's day, YYYY-MM-DD, which days to go are counted from. */
  date: text('date').notNull(),
  expectedMinutes: integer('expected_minutes').notNull(),
  pacing: text('pacing', { mode: 'json' }).$type<Pacing[]>().notNull(),
  /** The Taper's Workout IDs left, in order. */
  taper: text('taper', { mode: 'json' }).$type<string[]>().notNull(),
  fuelling: text('fuelling', { mode: 'json' })
    .$type<FuellingStep[]>()
    .notNull(),
  /** Set when a Pain Report's Restriction covers the day. */
  confirm: text('confirm', { mode: 'json' }).$type<
    NonNullable<RaceWeek['confirm']>
  >(),
})

/**
 * The Fuelling Checklist steps the Athlete ticked, by Goal Event and step
 * code. Only the phone writes it and nothing is sent, since the ticks
 * matter for one week and are not training data.
 */
export const fuellingTicks = sqliteTable(
  'fuelling_ticks',
  {
    goalEventId: text('goal_event_id').notNull(),
    code: text('code').notNull(),
    /** The Goal Event's day when ticked; the tick is forgotten once it has passed. */
    date: text('date').notNull(),
  },
  (table) => [primaryKey({ columns: [table.goalEventId, table.code] })]
)

/**
 * Whether the Athlete still races a Goal Event that a Pain Report covers,
 * answered on this phone for that Race Week, that report and its
 * Restriction, so a new report or a stricter Restriction asks again. Only the
 * phone writes it; it is not a Command.
 */
export const raceAnswers = sqliteTable(
  'race_answers',
  {
    goalEventId: text('goal_event_id').notNull(),
    painReportId: text('pain_report_id').notNull(),
    answer: text('answer').$type<'racing' | 'not-racing'>().notNull(),
    restriction: text('restriction'),
    /** The Goal Event's day when answered; the answer is forgotten once it has passed. */
    date: text('date').notNull(),
  },
  (table) => [primaryKey({ columns: [table.goalEventId, table.painReportId] })]
)

/**
 * Each Goal Event's latest Forecast, with its weekly history, as the last
 * Update that carried them said; read only, and replaced whole, so a
 * removed or passed Goal Event's Forecast goes.
 */
export const forecasts = sqliteTable('forecasts', {
  goalEventId: text('goal_event_id').primaryKey(),
  /** The Athlete's day it was worked out for, YYYY-MM-DD. */
  day: text('day').notNull(),
  /** `low`, `medium` or `high`, or a word a later engine adds. */
  confidence: text('confidence').notNull(),
  today: text('today', { mode: 'json' }).$type<ResultRange>(),
  onTheDay: text('on_the_day', { mode: 'json' }).$type<ResultRange>(),
  targets: text('targets', { mode: 'json' })
    .$type<{ which: string; target: Target; outlook: string }[]>()
    .notNull(),
  factors: text('factors', { mode: 'json' })
    .$type<ForecastReason[]>()
    .notNull(),
  gaps: text('gaps', { mode: 'json' }).$type<ForecastReason[]>().notNull(),
  improvements: text('improvements', { mode: 'json' })
    .$type<ForecastReason[]>()
    .notNull(),
  history: text('history', { mode: 'json' }).$type<ForecastWeek[]>().notNull(),
  /** How the current Phase moved it; null outside every Phase, or from an API before it. */
  phase: text('phase', { mode: 'json' }).$type<PhaseForecast>(),
  /** Its Goal Event's Strong Point and Limiter, or what judging waits for; null from an API before it. */
  judgement: text('judgement', { mode: 'json' }).$type<LimiterJudgement>(),
})

/**
 * How each A or B Goal Event raced in the last six weeks went, from its race
 * recap, replaced whole by each Update's last page, so the race still shows
 * once its recap has passed; read only, so it has no confirmed copy.
 */
export const races = sqliteTable('races', {
  goalEventId: text('goal_event_id').primaryKey(),
  resultSeconds: integer('result_seconds').notNull(),
  /** The range on the day its last Forecast gave before the race, or null with none. */
  forecast: text('forecast', { mode: 'json' }).$type<ResultRange>(),
})

const conversationColumns = () => ({
  /** The ID the phone made with the Conversation's first message. */
  id: text('id').primaryKey(),
  pinnedAt: integer('pinned_at', { mode: 'timestamp_ms' }),
  /** Archived while no message is newer, so asking again brings it back. */
  archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
  /** Its messages up to then are erased, here and on every other phone. */
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
})

/** What the Athlete did to each Conversation they pinned, archived or deleted, with the changes not yet sent applied. */
export const conversations = sqliteTable('conversations', conversationColumns())

/** The pinned, archived and deleted Conversations as TrainWise last sent them, which `conversations` is rebuilt from. */
export const confirmedConversations = sqliteTable(
  'confirmed_conversations',
  conversationColumns()
)

const workoutReviewColumns = () => ({
  /** The Activity the Workout Review is of, one review to an Activity. */
  activityId: text('activity_id').primaryKey(),
  readAt: integer('read_at', { mode: 'timestamp_ms' }),
  dismissedAt: integer('dismissed_at', { mode: 'timestamp_ms' }),
})

/** What the Athlete did with each Workout Review, read or dismissed, with the changes not yet sent applied; the reviews themselves are Coach turns. */
export const workoutReviews = sqliteTable(
  'workout_reviews',
  workoutReviewColumns()
)

/** Each Workout Review read or dismissed as TrainWise last sent it, which `workoutReviews` is rebuilt from. */
export const confirmedWorkoutReviews = sqliteTable(
  'confirmed_workout_reviews',
  workoutReviewColumns()
)

const insightColumns = () => ({
  id: text('id').primaryKey(),
  /** Such as `fatigue-rising`, or a newer word this build has no words for and leaves out. */
  kind: text('kind').notNull(),
  reason: text('reason', { mode: 'json' }).$type<Insight['reason']>().notNull(),
  /** The Proposal or Threshold Proposal it points at while that waits, or a kind this build cannot open. */
  suggests: text('suggests', { mode: 'json' }).$type<Insight['suggests']>(),
  /** The day it was raised, YYYY-MM-DD. */
  raisedOn: text('raised_on').notNull(),
  // Stored as the server decided them, so the Notification and every screen agree on what is good news and what notifies.
  win: integer('win', { mode: 'boolean' }).notNull().default(false),
  notifies: integer('notifies', { mode: 'boolean' }).notNull().default(true),
})

/** The open Insights, oldest first, with the ones dismissed on this phone and not yet sent taken out. */
export const insights = sqliteTable('insights', insightColumns())

/** The Insights as TrainWise last sent them, which `insights` is rebuilt from. */
export const confirmedInsights = sqliteTable(
  'confirmed_insights',
  insightColumns()
)

/**
 * The Athlete's latest Readiness, one row, replaced whole by each Update's
 * last page; read only, so it has no confirmed copy.
 */
export const readiness = sqliteTable(
  'readiness',
  {
    id: integer('id').primaryKey(),
    /** The Athlete's day it is for, YYYY-MM-DD; an earlier one than today shows as that day's. */
    day: text('day').notNull(),
    workedOutAt: integer('worked_out_at', { mode: 'timestamp_ms' }).notNull(),
    /** `ready`, `go-easier` or `easy-only`, or null when there is too little to judge. */
    judgement: text('judgement'),
    reasons: text('reasons', { mode: 'json' })
      .$type<{ code: string; params: Record<string, string | number> }[]>()
      .notNull(),
    parts: text('parts', { mode: 'json' }).$type<ReadinessPart[]>().notNull(),
  },
  (table) => [check('readiness_one_row', sql`${table.id} = 1`)]
)

/**
 * The Weekly Review of the last Week judged, one row, replaced whole by each
 * Update's last page that carries one and taken away by one that says there
 * is none; read only, so it has no confirmed copy.
 */
export const weeklyReview = sqliteTable(
  'weekly_review',
  {
    one: integer('one').primaryKey(),
    id: text('id').notNull(),
    /** The Monday of the Week judged, YYYY-MM-DD. */
    weekOf: text('week_of').notNull(),
    kept: integer('kept', { mode: 'boolean' }).notNull(),
    plannedLoad: integer('planned_load').notNull(),
    doneLoad: integer('done_load').notNull(),
    phase: text('phase', { mode: 'json' }).$type<WeeklyReview['phase']>(),
    // As TrainWise sent them, since a Win passes after a week and the phone may no longer hold it.
    wins: text('wins', { mode: 'json' })
      .$type<WeeklyReview['wins']>()
      .notNull(),
    forecasts: text('forecasts', { mode: 'json' })
      .$type<WeeklyReview['forecasts']>()
      .notNull(),
    ahead: text('ahead', { mode: 'json' })
      .$type<WeeklyReview['ahead']>()
      .notNull(),
    /** When the Athlete first opened this review on this phone, so Home stops offering it; null until then. */
    openedAt: text('opened_at'),
  },
  (table) => [check('weekly_review_one_row', sql`${table.one} = 1`)]
)

/** The Athlete's Wellness of the 7 days up to Readiness's day, replaced whole with it. */
export const wellnessDays = sqliteTable('wellness_days', {
  day: text('day').primaryKey(),
  values: text('values', { mode: 'json' })
    .$type<WellnessDay['values']>()
    .notNull(),
})

const checkInColumns = () => ({
  id: integer('id').primaryKey(),
  /** The Athlete's day it is for, and the last day it may be answered, YYYY-MM-DD. */
  day: text('day').notNull(),
  /** In the order they are asked, as TrainWise words them; the phone skips one it has no words for. */
  questions: text('questions', { mode: 'json' })
    .$type<CheckIn['questions']>()
    .notNull(),
  doubts: text('doubts', { mode: 'json' }).$type<CheckIn['doubts']>().notNull(),
  answers: text('answers', { mode: 'json' })
    .$type<CheckIn['answers']>()
    .notNull(),
})

/** Today's Check-in while it waits, one row, with the Athlete's unsent answers on top; none on a day nothing is asked. */
export const checkIns = sqliteTable('check_ins', checkInColumns(), (table) => [
  check('check_ins_one_row', sql`${table.id} = 1`),
])

/** The Check-in as TrainWise last sent it, which `check_ins` is rebuilt from. */
export const confirmedCheckIns = sqliteTable(
  'confirmed_check_ins',
  checkInColumns(),
  (table) => [check('confirmed_check_ins_one_row', sql`${table.id} = 1`)]
)

/**
 * Whether this phone reads Apple Health, in one row: none until the Athlete
 * first turns it on, then on or off since when. Only the phone knows, since
 * iOS asks on the phone alone.
 */
export const appleHealth = sqliteTable(
  'apple_health',
  {
    id: integer('id').primaryKey(),
    on: integer('on', { mode: 'boolean' }).notNull(),
    since: integer('since', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [check('apple_health_one_row', sql`${table.id} = 1`)]
)

/**
 * Each daily summary of Apple Health TrainWise accepted, or the Athlete gave
 * up sending as a stuck change, so only a new or changed one is sent again;
 * the screen counts only the accepted ones as received.
 */
export const appleHealthSent = sqliteTable(
  'apple_health_sent',
  {
    day: text('day').notNull(),
    measure: text('measure').$type<PhoneMeasure>().notNull(),
    value: real('value').notNull(),
    accepted: integer('accepted', { mode: 'boolean' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.day, table.measure] })]
)

/**
 * The one-time hints the Athlete has seen, such as where to tell TrainWise
 * something changed, by name, so none comes back. Only the phone writes it.
 */
export const seenHints = sqliteTable('seen_hints', {
  hint: text('hint').primaryKey(),
})

/**
 * The Athlete's Entitlement as TrainWise last sent it, one row; none until an
 * Update brings one. Read only, so it has no confirmed copy.
 */
export const entitlement = sqliteTable(
  'entitlement',
  {
    id: integer('id').primaryKey(),
    active: integer('active', { mode: 'boolean' }).notNull(),
    endsAt: integer('ends_at', { mode: 'timestamp_ms' }),
    kind: text('kind').$type<Entitlement['kind']>(),
    store: text('store').$type<Entitlement['store']>(),
    billing: text('billing').$type<NonNullable<Entitlement['billing']>>(),
    renews: integer('renews', { mode: 'boolean' }).notNull(),
    hadTrial: integer('had_trial', { mode: 'boolean' }).notNull(),
  },
  (table) => [check('entitlement_one_row', sql`${table.id} = 1`)]
)

/** The purchase that waits for access, and the Draft to accept once it arrives, if it was made for one. */
export const draftToAccept = sqliteTable(
  'draft_to_accept',
  {
    id: integer('id').primaryKey(),
    draftId: text('draft_id'),
    boughtAt: integer('bought_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(new Date(0)),
  },
  (table) => [check('draft_to_accept_one_row', sql`${table.id} = 1`)]
)

/** The purchase that ended without a clear answer, with the Draft it was for, if any, until a check or access settles it. */
export const unclearPurchase = sqliteTable(
  'unclear_purchase',
  {
    id: integer('id').primaryKey(),
    draftId: text('draft_id'),
  },
  (table) => [check('unclear_purchase_one_row', sql`${table.id} = 1`)]
)
