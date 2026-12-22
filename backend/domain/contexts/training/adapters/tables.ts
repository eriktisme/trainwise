import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  primaryKey,
  real,
  smallint,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import {
  type ActivityExercise,
  type ActivityInterval,
  type BestEffort,
  type HeartRatePace,
  type PowerCurvePoint,
  SPORTS,
  type TimeInZones,
} from '../domain/activity'
import type { MissedReason } from '../app/ports'
import type { Comparison } from '../domain/comparison'
import { MATCH_STATUSES } from '../domain/match'
import { QUESTION_ANSWERS, QUESTION_REASONS } from '../domain/question'

// Grants, policies and FORCE are in 0007_training_access.sql, which drizzle-kit cannot write.
export const trainingSchema = pgSchema('training')

export const sport = trainingSchema.enum('sport', SPORTS)

export const activities = trainingSchema
  .table(
    'activities',
    {
      id: uuid('id').primaryKey(),
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      sport: sport('sport').notNull(),
      name: text('name').notNull(),
      startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
      durationSeconds: integer('duration_seconds').notNull(),
      distanceMeters: integer('distance_meters'),
      averageHeartRate: integer('average_heart_rate'),
      averagePower: integer('average_power'),
      trainingLoad: integer('training_load').notNull(),
      // The Athlete's own day it started on, which a Workout's date is in; null when the Provider did not say.
      startedOn: date('started_on'),
      // Null when the Provider sent no intervals, as a list of Activities never does.
      intervals: jsonb('intervals').$type<readonly ActivityInterval[]>(),
      // A strength session's Exercises and sets; null when the Provider sent none, as Intervals.icu never does.
      exercises: jsonb('exercises').$type<readonly ActivityExercise[]>(),
      // Null for an Activity no Provider sent, such as a Synthetic Athlete's.
      provider: text('provider'),
      providerActivityId: text('provider_activity_id'),
      // The Provider's ID for the account that sent it, such as an Intervals.icu athlete; null for one stored before it was kept.
      providerAccount: text('provider_account'),
      // Null when the device recorded no climb, as indoors.
      elevationGainMeters: integer('elevation_gain_meters'),
      deviceName: text('device_name'),
      // Whether the Provider marks it a race; null when it does not say, as for one stored before this was kept.
      race: boolean('race'),
      // Worked out from what the Provider recorded after the Activity was stored; null until measured, or when there is none.
      best20MinutePower: integer('best_20_minute_power'),
      paceByHeartRate:
        jsonb('pace_by_heart_rate').$type<readonly HeartRatePace[]>(),
      heartRateDrift: real('heart_rate_drift'),
      // Null until the Provider was asked, which measuring does for one stored before it was kept.
      timeInZones: jsonb('time_in_zones').$type<TimeInZones>(),
      bestEfforts: jsonb('best_efforts').$type<readonly BestEffort[]>(),
      powerCurve: jsonb('power_curve').$type<readonly PowerCurvePoint[]>(),
      // The Athlete hid its Best Efforts from their bests; never set by a Provider, so storing it again keeps it.
      bestsHidden: boolean('bests_hidden').notNull().default(false),
      // The distances or durations of the Best Efforts the Athlete hid one by one, as `bestEfforts` or `powerCurve` name them.
      hiddenEfforts: jsonb('hidden_efforts')
        .$type<readonly number[]>()
        .notNull()
        .default([]),
      // When it was last measured; null while it waits, as after the Provider changed it.
      measuredAt: timestamp('measured_at', { withTimezone: true }),
      // How many times a run's pace curves failed while it had no Best Efforts, so measuring gives up after a few.
      paceTries: smallint('pace_tries').notNull().default(0),
      createdAt: timestamp('created_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      // Its place in the Athlete's Update, numbered as its transaction commits; null only until then.
      storedSeq: bigint('stored_seq', { mode: 'number' }),
    },
    (table) => [
      index('activities_athlete_started_at').on(
        table.athleteId,
        table.startedAt
      ),
      // An Update pages through an Athlete's Activities in the order TrainWise stored them.
      index('activities_athlete_created_at').on(
        table.athleteId,
        table.createdAt,
        table.id
      ),
      index('activities_athlete_stored_seq').on(
        table.athleteId,
        table.storedSeq
      ),
      // Measuring finds the newest Activities still waiting.
      index('activities_athlete_unmeasured')
        .on(table.athleteId, table.startedAt)
        .where(
          sql`(${table.measuredAt} is null or ${table.timeInZones} is null) and ${table.provider} is not null`
        ),
      // Once each: the same Activity from the same Provider is never stored twice for an Athlete.
      uniqueIndex('activities_athlete_provider_activity').on(
        table.athleteId,
        table.provider,
        table.providerActivityId
      ),
      check(
        'activities_provider_with_its_id',
        sql`(${table.provider} is null) = (${table.providerActivityId} is null)`
      ),
      check('activities_duration_positive', sql`${table.durationSeconds} > 0`),
      check(
        'activities_training_load_not_negative',
        sql`${table.trainingLoad} >= 0`
      ),
    ]
  )
  .enableRLS()

// An Activity removed since a phone last asked: only its IDs, kept so the Update can say it went.
// One small row per removal, never cleared: a phone that has not asked for months must still hear of each.
export const removedActivities = trainingSchema
  .table(
    'removed_activities',
    {
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      removedAt: timestamp('removed_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      storedSeq: bigint('stored_seq', { mode: 'number' }),
      // Which Provider's Activity it was, so a fetch begun before the removal never brings it back.
      provider: text('provider'),
      providerActivityId: text('provider_activity_id'),
    },
    (table) => [
      index('removed_activities_athlete_stored_seq').on(
        table.athleteId,
        table.storedSeq
      ),
      index('removed_activities_athlete_provider_activity').on(
        table.athleteId,
        table.provider,
        table.providerActivityId
      ),
    ]
  )
  .enableRLS()

/*
 * The last place each Athlete's Update has handed out. A writer takes the
 * row's lock before numbering, so numbers follow the order writers commit in.
 */
export const updateCounters = trainingSchema
  .table('update_counters', {
    athleteId: uuid('athlete_id').primaryKey(),
    last: bigint('last', { mode: 'number' }).notNull().default(0),
  })
  .enableRLS()

export const matchStatus = trainingSchema.enum('match_status', MATCH_STATUSES)

/*
 * What became of each Activity on a day an approved Season Plan covers. An
 * Activity on a day no plan covers has no row. The Workout is a plain ID
 * from the planning context, without a foreign key.
 */
export const activityMatches = trainingSchema
  .table(
    'activity_matches',
    {
      activityId: uuid('activity_id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      status: matchStatus('status').notNull(),
      workoutId: uuid('workout_id'),
      workoutDate: date('workout_date'),
      comparison: jsonb('comparison').$type<Comparison>(),
      matchedAt: timestamp('matched_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('activity_matches_athlete_workout').on(
        table.athleteId,
        table.workoutId
      ),
      index('activity_matches_athlete_workout_date').on(
        table.athleteId,
        table.workoutDate
      ),
      check(
        'activity_matches_workout_with_status',
        sql`(${table.workoutId} is not null) = (${table.status} in ('matched', 'replaced'))`
      ),
    ]
  )
  .enableRLS()

// A Workout whose day has ended where the Athlete is, or everywhere without a time zone, with no Activity matched to it or answered as it.
export const missedWorkouts = trainingSchema
  .table(
    'missed_workouts',
    {
      workoutId: uuid('workout_id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      date: date('date').notNull(),
      sport: sport('sport').notNull(),
      // How planning answered it without a Proposal, such as a skip, as the engine's reason codes.
      reasons: jsonb('reasons')
        .$type<readonly MissedReason[]>()
        .notNull()
        .default([]),
      markedAt: timestamp('marked_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('missed_workouts_athlete_date').on(table.athleteId, table.date),
    ]
  )
  .enableRLS()

/*
 * How hard the Athlete says each Activity felt, from 1 to 10: their own view,
 * kept apart from what the device measured so it never changes the Activity.
 * An Activity has one at most, and no foreign key, like every reference here.
 */
export const perceivedEfforts = trainingSchema
  .table(
    'perceived_efforts',
    {
      activityId: uuid('activity_id').notNull(),
      athleteId: uuid('athlete_id').notNull(),
      effort: smallint('effort').notNull(),
      ratedAt: timestamp('rated_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.activityId] }),
      check(
        'perceived_efforts_effort_in_range',
        sql`${table.effort} between 1 and 10`
      ),
    ]
  )
  .enableRLS()

export const questionReason = trainingSchema.enum(
  'question_reason',
  QUESTION_REASONS
)

export const questionAnswer = trainingSchema.enum(
  'question_answer',
  QUESTION_ANSWERS
)

/*
 * The one question asked about an Activity that departed from its Workout,
 * and the Athlete's answer: their own account, kept apart from what the
 * device measured so it never changes the Activity. One row per Activity,
 * kept once withdrawn, so no Activity is ever asked about twice.
 */
export const activityQuestions = trainingSchema
  .table(
    'activity_questions',
    {
      activityId: uuid('activity_id').notNull(),
      athleteId: uuid('athlete_id').notNull(),
      reasons: questionReason('reasons').array().notNull(),
      // The last day it may be answered, in the Activity's own day.
      expiresOn: date('expires_on').notNull(),
      askedAt: timestamp('asked_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      // Set once the Activity no longer departs from a Workout, while unanswered.
      withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
      answer: questionAnswer('answer'),
      // The Pain Report "it hurt" became, a plain ID from planning.
      painId: uuid('pain_id'),
      answeredAt: timestamp('answered_at', { withTimezone: true }),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.activityId] }),
      check(
        'activity_questions_pain_with_it_hurt',
        sql`(${table.painId} is not null) = (${table.answer} is not distinct from 'it-hurt')`
      ),
      check(
        'activity_questions_answered_with_answer',
        sql`(${table.answeredAt} is null) = (${table.answer} is null)`
      ),
    ]
  )
  .enableRLS()
