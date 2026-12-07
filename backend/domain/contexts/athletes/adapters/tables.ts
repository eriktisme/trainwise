import { sql } from 'drizzle-orm'
import { pgPolicy, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'

import { apiRole, signedInAthlete, signedInUser } from '../../../db/access'

/* The athletes context's own Postgres schema; no other context's adapters touch it. */
export const athletesSchema = pgSchema('athletes')

/*
 * Where a User becomes an Athlete, so it is the one table a row is also found
 * by its User: a request knows only its User until it has read this row.
 */
export const athletes = athletesSchema.table(
  'athletes',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    pgPolicy('athletes_own', {
      for: 'all',
      to: apiRole,
      using: sql`${table.id} = ${signedInAthlete} or ${table.userId} = ${signedInUser}`,
    }),
  ]
)

export const athleteProfiles = athletesSchema.table(
  'athlete_profiles',
  {
    athleteId: uuid('athlete_id')
      .primaryKey()
      .references(() => athletes.id),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    pgPolicy('athlete_profiles_own', {
      for: 'all',
      to: apiRole,
      using: sql`${table.athleteId} = ${signedInAthlete}`,
    }),
  ]
)
