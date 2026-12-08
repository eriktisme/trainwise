import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import { type ActivityInterval, SPORTS } from '../domain/activity'
import type { Comparison } from '../domain/comparison'
import { MATCH_STATUSES } from '../domain/match'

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
      // Null for an Activity no Provider sent, such as a Synthetic Athlete's.
      provider: text('provider'),
      providerActivityId: text('provider_activity_id'),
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

// A Workout whose day ended everywhere with no Activity matched to it or answered as it.
export const missedWorkouts = trainingSchema
  .table(
    'missed_workouts',
    {
      workoutId: uuid('workout_id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      date: date('date').notNull(),
      sport: sport('sport').notNull(),
      markedAt: timestamp('marked_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('missed_workouts_athlete_date').on(table.athleteId, table.date),
    ]
  )
  .enableRLS()
