import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import { GOAL_EVENT_SPORTS, PRIORITIES } from '../domain/goal-event'

// Grants, policies and FORCE are in 0016_planning_access.sql, which drizzle-kit cannot write.
export const planningSchema = pgSchema('planning')

export const goalEventSport = planningSchema.enum(
  'goal_event_sport',
  GOAL_EVENT_SPORTS
)

export const priority = planningSchema.enum('priority', PRIORITIES)

export const goalEvents = planningSchema
  .table(
    'goal_events',
    {
      id: uuid('id').primaryKey(),
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      name: text('name').notNull(),
      date: date('date', { mode: 'string' }).notNull(),
      sport: goalEventSport('sport').notNull(),
      distanceMeters: integer('distance_meters').notNull(),
      priority: priority('priority').notNull(),
      // Null when the minimum Target is simply finishing.
      minimumTargetSeconds: integer('minimum_target_seconds'),
      // Null when there is no stretch Target.
      stretchTargetSeconds: integer('stretch_target_seconds'),
      createdAt: timestamp('created_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      removedAt: timestamp('removed_at', { withTimezone: true }),
    },
    (table) => [
      index('goal_events_athlete_date').on(table.athleteId, table.date),
      check('goal_events_name_not_blank', sql`btrim(${table.name}) <> ''`),
      check('goal_events_distance_positive', sql`${table.distanceMeters} > 0`),
      check(
        'goal_events_minimum_target_positive',
        sql`${table.minimumTargetSeconds} > 0`
      ),
      check(
        'goal_events_stretch_target_harder',
        sql`${table.stretchTargetSeconds} > 0 and ${table.stretchTargetSeconds} < coalesce(${table.minimumTargetSeconds}, 2147483647)`
      ),
    ]
  )
  .enableRLS()
