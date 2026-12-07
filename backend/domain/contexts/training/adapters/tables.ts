import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import { SPORTS } from '../domain/activity'

/*
 * The training context's own Postgres schema; no other context's adapters
 * touch it. Its grants and policies live in 0007_training_access.sql.
 */
export const trainingSchema = pgSchema('training')

export const sport = trainingSchema.enum('sport', SPORTS)

export const activities = trainingSchema
  .table(
    'activities',
    {
      id: uuid('id').primaryKey(),
      // The Athlete's ID, without a foreign key: athletes is another context.
      athleteId: uuid('athlete_id').notNull(),
      sport: sport('sport').notNull(),
      name: text('name').notNull(),
      startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
      durationSeconds: integer('duration_seconds').notNull(),
      distanceMeters: integer('distance_meters'),
      averageHeartRate: integer('average_heart_rate'),
      averagePower: integer('average_power'),
      trainingLoad: integer('training_load').notNull(),
      createdAt: timestamp('created_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('activities_athlete_started_at').on(
        table.athleteId,
        table.startedAt
      ),
      check('activities_duration_positive', sql`${table.durationSeconds} > 0`),
      check(
        'activities_training_load_not_negative',
        sql`${table.trainingLoad} >= 0`
      ),
    ]
  )
  .enableRLS()
