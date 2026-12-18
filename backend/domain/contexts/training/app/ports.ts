import type {
  ActivitySource,
  ActivityToMeasure,
  MeasuredActivity,
  NewActivity,
  ProviderActivity,
  Sport,
} from '../domain/activity'
import type { Match } from '../domain/match'
import type { QuestionAnswer, QuestionReason } from '../domain/question'
import type { ActivityToMatch } from '../domain/matching'

export interface AthletesActivities {
  /** Skips an Activity already recorded, by its ID, and answers how many were new. */
  readonly record: (activities: readonly NewActivity[]) => Promise<number>
  /** Adds an Activity from a Provider, or replaces the one stored under its ID there, and answers how many were new or changed. */
  readonly recordFrom: (
    source: ActivitySource,
    activities: readonly ProviderActivity[],
    options?: {
      /** Skips one removed at a place in the Update after this, so a fetch begun before the removal never brings it back. */
      readonly notRemovedAfter?: number
    }
  ) => Promise<number>
  /** Removes the Activities stored under these IDs at the Provider, and answers how many there were. */
  readonly removeFrom: (
    provider: string,
    providerActivityIds: readonly string[]
  ) => Promise<number>
  /** Removes the Provider's Activities from any other account, and answers how many there were; one whose account is unknown stays. */
  readonly removeOtherAccounts: (source: ActivitySource) => Promise<number>
  /** Marks the Provider's Activities stored before their account was kept as this account's. */
  readonly claimUnknown: (source: ActivitySource) => Promise<void>
  /** The last place in the Athlete's Update handed out so far. */
  readonly position: () => Promise<number>
  /** Numbers rows written without a place, such as by a Worker on older code. */
  readonly numberWaiting: () => Promise<void>
  /** The newest of the Provider's Activities not yet measured, at most `limit`. */
  readonly toMeasure: (
    provider: string,
    limit: number
  ) => Promise<ActivityToMeasure[]>
  /** Stores what measuring found, marks each measured, asks for the Forecasts again when any changed, and answers how many the phone is sent again. */
  readonly recordMeasures: (
    provider: string,
    measured: readonly MeasuredActivity[]
  ) => Promise<number>
}

export interface AthletesEfforts {
  /** Sets the effort, or with null takes it back, and sends the Activity to the phone again when that changed it. */
  readonly rate: (activityId: string, effort: number | null) => Promise<void>
}

/** Which of an Activity's Best Efforts the Athlete hid: all of them, and the distances or durations of those hidden one by one. */
export interface BestsHiding {
  readonly bestsHidden: boolean
  readonly hiddenEfforts: readonly number[]
}

export interface HiddenBests {
  /** What the Athlete hid of the Activity, or undefined when they have no such Activity. */
  readonly of: (activityId: string) => Promise<BestsHiding | undefined>
  /** Keeps what they hid, sending the Activity to the phone again. */
  readonly keep: (activityId: string, hiding: BestsHiding) => Promise<void>
}

/** An Activity as matching reads it, with what it was matched to, or null when no row says, and how hard the Athlete said it felt. */
export interface StoredActivityToMatch extends ActivityToMatch {
  readonly match: Match | null
  readonly effort: number | null
}

/** Asks the Coach for Workout Reviews, each named after its Activity, so asking again changes nothing. */
export interface WorkoutReviews {
  /** Asks for the Workout Review of an Activity that stands out. */
  readonly ask: (activityId: string) => Promise<void>
  /** Asks the Coach to add to it once, after a rating changed what it says. */
  readonly askAgain: (activityId: string) => Promise<void>
}

export interface MissedWorkout {
  readonly workoutId: string
  readonly date: string
  readonly sport: Sport
}

/** A reason planning gave a Missed Workout it answered without a Proposal, as the engine's code and its params. */
export interface MissedReason {
  readonly code: string
  readonly params: Readonly<Record<string, string | number>>
}

export interface AthletesMatches {
  /** Holds the Athlete's matching until the transaction ends, so a run and an answer never interleave. */
  readonly lock: () => Promise<void>
  /** The Activities that started on these days, both included, by the Athlete's own day where known. */
  readonly activitiesOn: (
    from: string,
    until: string
  ) => Promise<StoredActivityToMatch[]>
  readonly activity: (id: string) => Promise<StoredActivityToMatch | null>
  /** The Workouts on these days an Athlete answered an Activity was done in place of. */
  readonly answeredWorkouts: (
    from: string,
    until: string
  ) => Promise<ReadonlySet<string>>
  /** The Activity matched to the Workout or answered as it, if any. */
  readonly doneAs: (workoutId: string) => Promise<string | null>
  /** Stores each Match that differs from the one stored, never over an Athlete's answer, and sends its Activity to the phone again. */
  readonly save: (matches: ReadonlyMap<string, Match>) => Promise<number>
  /** Stores the Athlete's answer, over whatever was stored, and sends the Activity to the phone again. */
  readonly answer: (activityId: string, match: Match) => Promise<void>
  /** Asks for the days from `from` to `until` to be matched again once this transaction commits. */
  readonly rematch: (from: string, until: string) => Promise<void>
  /** Makes these exactly the Missed Workouts of these days, both included. */
  readonly markMissed: (
    from: string,
    until: string,
    missed: readonly MissedWorkout[]
  ) => Promise<void>
  /** No longer missed, as once an Activity is answered as it. */
  readonly unmarkMissed: (workoutId: string) => Promise<void>
}

/** A question to ask about an Activity. */
export interface QuestionToAsk {
  readonly activityId: string
  readonly reasons: readonly QuestionReason[]
  readonly expiresOn: string
}

/** A question as answering reads it. */
export interface StoredQuestion {
  readonly expiresOn: string
  /** Withdrawn once its Activity no longer departs from a Workout, before it was answered. */
  readonly withdrawn: boolean
  readonly answer: QuestionAnswer | null
}

export interface AthletesQuestions {
  /** Asks each one, unless its Activity was ever asked about, and sends the Activity to the phone again; answers how many were new. */
  readonly ask: (questions: readonly QuestionToAsk[]) => Promise<number>
  /** Withdraws the unanswered questions about these Activities, and sends each to the phone again. */
  readonly withdraw: (activityIds: readonly string[]) => Promise<void>
  readonly find: (activityId: string) => Promise<StoredQuestion | null>
  /** Whether the Athlete has this Activity, so a refusal says which is missing. */
  readonly hasActivity: (activityId: string) => Promise<boolean>
  /**
   * Stores the answer, with the Pain Report "it hurt" became, and sends the
   * Activity to the phone again when that changed it; false, storing
   * nothing, once the question was withdrawn, as by matching meanwhile.
   */
  readonly answer: (
    activityId: string,
    answer: QuestionAnswer,
    painId: string | null
  ) => Promise<boolean>
}
