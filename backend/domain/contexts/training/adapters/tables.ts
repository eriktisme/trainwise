import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import { SPORTS } from '../domain/activity'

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
      // Null for an Activity no Provider sent, such as a Synthetic Athlete's.
      provider: text('provider'),
      providerActivityId: text('provider_activity_id'),
      createdAt: timestamp('created_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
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
