import { z } from 'zod'

import { Activity } from './activities'
import { GoalEvent } from './goal-events'
import { Availability } from './availability'
import { CheckIn } from './check-ins'
import { ChosenSports } from './chosen-sports'
import { Forecast } from './forecasts'
import { COACH_TURNS_PER_PAGE, CoachTurn } from './coach'
import { CoachSettings } from './coach-settings'
import { Consents } from './consents'
import { Entitlement } from './entitlements'
import {
  ExerciseChange,
  ExerciseList,
  ExerciseMark,
  MOST_EXERCISE_MARKS,
} from './exercise-changes'
import { ConversationState, MOST_CONVERSATIONS } from './conversations'
import { ImportProgress } from './imports'
import {
  Insight,
  MOST_INSIGHTS,
  MOST_RACE_RESULTS,
  RaceResult,
} from './insights'
import { Interruption } from './interruptions'
import { MissedWorkout } from './matches'
import { PainReport } from './pain'
import { Proposal } from './proposals'
import { MOST_RACE_WEEKS, RaceWeek } from './race-weeks'
import { Readiness, WellnessDay } from './readiness'
import { WorkoutDelivery } from './providers'
import { NotPlanned, SeasonPlans } from './season-plans'
import {
  FirstThresholdProposal,
  MOST_THRESHOLD_CHANGES,
  ThresholdChange,
  ThresholdProposal,
  Thresholds,
} from './thresholds'
import { WeeklyReview } from './weekly-review'
import { WorkoutOptions } from './workout-options'
import { MOST_WORKOUT_REVIEWS, WorkoutReviewState } from './workout-reviews'

/** The query parameter, `?foreground=1`, an Update carries only while the app is in front, so it may decide today's Check-in before the night has arrived. */
export const FOREGROUND_PARAMETER = 'foreground'

/**
 * The header every request from the app names the phone's IANA time zone in,
 * such as `Europe/Amsterdam`, and an Update keeps. A header rather than a
 * Command, since one queued offline could arrive after a newer zone and undo it.
 */
export const TIME_ZONE_HEADER = 'Time-Zone'

/** The header every request from the app names its version and build number in, such as `1.4.0+12`, for the API's log only: no answer may depend on it. */
export const APP_VERSION_HEADER = 'App-Version'

/** The header a development build's Update carries to have the local API notice Insights that many days ahead, for the end-to-end flows; every other API ignores it. */
export const TEST_DAYS_AHEAD_HEADER = 'Test-Days-Ahead'

/** What changed in one kind of record: records to add or replace, and IDs to remove. */
const RecordChanges = <T extends z.ZodType>(record: T) =>
  z.object({
    changed: z.array(record),
    removed: z.array(z.uuid()),
  })

/**
 * One page of an Update: what changed for the signed-in Athlete since a
 * cursor, as `GET /v1/updates` answers it.
 */
export const UpdatePage = z.object({
  activities: RecordChanges(Activity),
  /**
   * The Athlete's Thresholds and Zones, whole, on every page, since they are
   * small; null until they are first copied, and absent from an older API.
   */
  thresholds: Thresholds.nullable().optional(),
  /**
   * How the Athlete's Thresholds moved, each change oldest first, the newest
   * `MOST_THRESHOLD_CHANGES` at most, whole on an Update's last page; absent
   * from other pages and from an older API, which leave what the phone has.
   */
  thresholdHistory: z
    .array(ThresholdChange)
    .max(MOST_THRESHOLD_CHANGES)
    .optional(),
  /**
   * Every Goal Event the Athlete has, whole, on every page, so the phone
   * replaces its own with them; at most 100, as the planning context allows.
   * Absent from an older API, which leaves what the phone has.
   */
  goalEvents: z.array(GoalEvent).optional(),
  /**
   * The Athlete's Availability, whole on every page, since it is one small
   * record; null until they first set it, and absent from an older API.
   */
  availability: Availability.nullable().optional(),
  /**
   * The Athlete's Chosen Sports, whole on every page, since they are one
   * small record; null until they first choose, and absent from an older API.
   */
  chosenSports: ChosenSports.nullable().optional(),
  /**
   * The Athlete's Coach Settings, whole on every page, since they are one
   * small record; null until they first change one, when the phone uses
   * `DEFAULT_COACH_SETTINGS`, and absent from an older API. An API from
   * before the Check-ins, Insights, Weekly Review or Workout Reviews switch
   * leaves it out, so
   * it reads as on.
   */
  coachSettings: CoachSettings.extend({
    notifyCheckIns: z.boolean().default(true),
    notifyInsights: z.boolean().default(true),
    notifyWeeklyReview: z.boolean().default(true),
    notifyWorkoutReviews: z.boolean().default(true),
  })
    .nullable()
    .optional(),
  /**
   * What the Athlete agreed to, whole on every page, since it is one small
   * record; absent from an older API, which leaves what the phone has.
   */
  consents: Consents.optional(),
  /**
   * The Athlete's Entitlement, whole on every page, since it is one small
   * record; absent from an older API, which leaves what the phone has.
   */
  entitlement: Entitlement.optional(),
  /**
   * Every Interruption, ended or not, whole on every page, since an Athlete
   * has few, so one they removed stops arriving; absent from an older API.
   */
  interruptions: z.array(Interruption).optional(),
  /**
   * The current Season Plan and the newest Draft, whole, never the Versions
   * before them; absent while the phone names these in `?seasonPlans=`, and
   * from an older API, which both leave what the phone has.
   */
  seasonPlans: SeasonPlans.optional(),
  /**
   * What the plan leaves out since the Athlete declined a Draft, whole on
   * every page and apart from `seasonPlans`, since it can change without
   * either Version changing, such as when the Athlete undoes the change they
   * declined; null when nothing is, and absent from an older API, which
   * leaves what the phone has.
   */
  notPlanned: NotPlanned.nullable().optional(),
  /**
   * Every Workout sent to Intervals.icu or Hevy and where it stands, whole on
   * every page, since only the coming week's and the next strength sessions
   * are kept; absent from an older API.
   */
  deliveries: z.array(WorkoutDelivery).optional(),
  /**
   * The current Season Plan's Missed Workouts, whole on every page, so one
   * an Activity took back simply stops arriving; absent from an older API.
   */
  missedWorkouts: z.array(MissedWorkout).optional(),
  /**
   * Every Proposal the Athlete may still approve, whole on every page, so
   * one answered or outdated simply stops arriving, the 20 oldest at most;
   * absent from an older API.
   */
  proposals: z.array(Proposal).max(20).optional(),
  /**
   * The Workout Options of each Workout from today, while nothing today is
   * done, to the end of next Week, whole on an Update's last page, since
   * checking them costs the API time, so one that no longer fits simply stops
   * arriving; absent from other pages and from an older API, which leave what
   * the phone has.
   */
  workoutOptions: z.array(WorkoutOptions).max(30).optional(),
  /**
   * Each Threshold that recent Activities show has likely moved, at most one
   * per Sport and measure, whole on each page once no more Activities wait,
   * so also while Coach turns still page, so one answered or no longer shown
   * simply stops arriving; absent from other pages and from an older API,
   * which leave what the phone has.
   */
  thresholdProposals: z.array(ThresholdProposal).max(4).optional(),
  /**
   * The first Thresholds proposed, on the same pages as `thresholdProposals`.
   * Apart from them, since an older phone refuses a whole Update that holds
   * one with no current value.
   */
  firstThresholdProposals: z.array(FirstThresholdProposal).max(4).optional(),
  /**
   * The Race Week of each A or B Goal Event from 7 days before it to the day
   * itself, whole on an Update's last page, so one past simply stops
   * arriving; absent from other pages and from an older API, which leave
   * what the phone has.
   */
  raceWeeks: z.array(RaceWeek).max(MOST_RACE_WEEKS).optional(),
  /**
   * The latest Forecast of each Goal Event not yet past, with its weekly
   * history, soonest first, whole on an Update's last page, so one past or
   * deleted simply stops arriving; absent from other pages and from an older
   * API, which leave what the phone has.
   */
  forecasts: z.array(Forecast).max(100).optional(),
  /**
   * The Insights open now, oldest first, whole on an Update's last page, so
   * one that passed simply stops arriving; absent from other pages and from
   * an older API, which leave what the phone has.
   */
  insights: z.array(Insight).max(MOST_INSIGHTS).optional(),
  /**
   * How each A or B Goal Event raced in the last six weeks went, oldest
   * first, whole on an Update's last page, so one older simply stops
   * arriving; absent from other pages and from an older API, which leave
   * what the phone has.
   */
  races: z.array(RaceResult).max(MOST_RACE_RESULTS).optional(),
  /**
   * The Weekly Review of the last Week judged, whole on an Update's last
   * page from early Monday, once that Week is judged, until the next is;
   * null with none, and absent from other pages and from an older API,
   * which leave what the phone has.
   */
  weeklyReview: WeeklyReview.nullable().optional(),
  /**
   * The Athlete's Readiness today, whole on an Update's last page, worked out
   * again from what has arrived; absent from other pages and from an older
   * API, which leave what the phone has.
   */
  readiness: Readiness.optional(),
  /**
   * The Athlete's Wellness of the 7 days up to Readiness's day, oldest first,
   * whole on an Update's last page, a day with none left out; absent from
   * other pages and from an older API.
   */
  wellness: z.array(WellnessDay).max(31).optional(),
  /**
   * Today's Check-in while it waits, with the Athlete's answers so far,
   * whole on an Update's last page; null when none is asked today, and
   * absent from other pages and from an older API, which leave what the
   * phone has.
   */
  checkIn: CheckIn.nullable().optional(),
  /**
   * The Pain Reports of the last four weeks, whole on every page, so the
   * phone says what to do about new pain with the stricter rule of any
   * earlier one still running, with no signal; absent from an older API.
   */
  painReports: z.array(PainReport).max(100).optional(),
  /**
   * The Athlete's turns with the Coach settled after the cursor, in the order
   * they settled, so the phone adds or replaces each by its ID; absent from
   * an older API.
   */
  coachTurns: z.array(CoachTurn).max(COACH_TURNS_PER_PAGE).optional(),
  /**
   * When this month's limit on the Coach was last raised for the Athlete, so
   * the phone lets them ask again after an answer that said it was reached;
   * null when it was not, on an Update's last page for a phone that keeps
   * Coach turns, and absent from other pages and from an older API, which
   * leave what the phone has.
   */
  coachLimitRaisedAt: z.iso.datetime().nullable().optional(),
  /**
   * Every Conversation the Athlete pinned, archived or deleted, whole on an
   * Update's last page for a phone that keeps Coach turns, so one unpinned
   * or unarchived simply stops arriving; absent from other pages and from
   * an older API, which leave what the phone has.
   */
  conversations: z.array(ConversationState).max(MOST_CONVERSATIONS).optional(),
  /**
   * Every Workout Review the Athlete read or dismissed, whole on an Update's
   * last page for a phone that keeps Coach turns, which carry the reviews
   * themselves; absent from other pages and from an older API, which leave
   * what the phone has.
   */
  workoutReviews: z
    .array(WorkoutReviewState)
    .max(MOST_WORKOUT_REVIEWS)
    .optional(),
  /**
   * The Athlete's Exercise List, whole, on an Update's last page, only when
   * it differs from the one the phone named in `?exerciseList=`; null when
   * TrainWise holds none, such as without Hevy, and absent otherwise and
   * from an older API, which leave what the phone has.
   */
  exerciseList: ExerciseList.nullable().optional(),
  /**
   * The Athlete's own changes to strength Workouts from a week ago on, whole
   * on every page, so one undone simply stops arriving; absent from an older
   * API.
   */
  exerciseChanges: z.array(ExerciseChange).max(30).optional(),
  /** The exercises the Athlete likes and avoids, whole on every page; absent from an older API. */
  exerciseMarks: z.array(ExerciseMark).max(MOST_EXERCISE_MARKS).optional(),
  /** Opaque: the phone sends it back as `?cursor=` to ask for what changed after this page. */
  cursor: z.string().min(1),
  /** True when more changes wait, so the phone asks again straight away with the new cursor. */
  hasMore: z.boolean(),
  /**
   * The Import as it stands now, on every page rather than as a change, or
   * null when there is none, such as after a disconnect. Absent from an API
   * that predates it, which the phone takes as nothing to change.
   */
  import: ImportProgress.nullable().optional(),
})

export type UpdatePage = z.infer<typeof UpdatePage>
