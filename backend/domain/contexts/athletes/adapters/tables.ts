import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import type { PreferredDay, Weekday } from '../domain/availability'
import { INTERRUPTION_TYPES, RESTRICTIONS } from '../domain/interruption'

// Policies, grants and FORCE are in the _access migrations: drizzle-kit cannot write the function they call.
export const athletesSchema = pgSchema('athletes')

export const athletes = athletesSchema
  .table('athletes', {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull().unique(),
    // Fixed once made: no role is granted UPDATE on this table.
    synthetic: boolean('synthetic').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  })
  .enableRLS()

export const athleteProfiles = athletesSchema
  .table('athlete_profiles', {
    athleteId: uuid('athlete_id')
      .primaryKey()
      .references(() => athletes.id),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  })
  .enableRLS()

export const availabilities = athletesSchema
  .table(
    'availabilities',
    {
      athleteId: uuid('athlete_id')
        .primaryKey()
        .references(() => athletes.id),
      // Whole minutes, since hours come in half-hour steps.
      minutesPerWeek: integer('minutes_per_week').notNull(),
      preferredDays: jsonb('preferred_days')
        .$type<readonly PreferredDay[]>()
        .notNull(),
      doubleDays: jsonb('double_days').$type<readonly Weekday[]>().notNull(),
      gymAccess: boolean('gym_access').notNull(),
    },
    (table) => [
      check(
        'availabilities_minutes_per_week',
        sql`${table.minutesPerWeek} between 30 and 2400 and ${table.minutesPerWeek} % 30 = 0`
      ),
    ]
  )
  .enableRLS()

export const interruptionType = athletesSchema.enum(
  'interruption_type',
  INTERRUPTION_TYPES
)

export const restriction = athletesSchema.enum('restriction', RESTRICTIONS)

// No notes column: an illness, injury or surgery is health data, so only its type and restriction are kept.
export const interruptions = athletesSchema
  .table(
    'interruptions',
    {
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id')
        .notNull()
        .references(() => athletes.id),
      type: interruptionType('type').notNull(),
      startsOn: date('starts_on', { mode: 'string' }).notNull(),
      // Null while it runs until cleared.
      endsOn: date('ends_on', { mode: 'string' }),
      restriction: restriction('restriction'),
    },
    (table) => [
      index('interruptions_athlete_starts_on').on(
        table.athleteId,
        table.startsOn
      ),
      check(
        'interruptions_ends_after_start',
        sql`${table.endsOn} >= ${table.startsOn}`
      ),
      // The list mirrors MEDICAL_TYPES in domain/interruption.ts; change both together.
      check(
        'interruptions_medical_only',
        sql`${table.type} in ('illness', 'injury', 'surgery') or (${table.restriction} is null and ${table.endsOn} is not null)`
      ),
    ]
  )
  .enableRLS()
