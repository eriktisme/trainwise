import { pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'

/*
 * The athletes context's own Postgres schema; no other context's adapters
 * touch it. Row-level security is switched on here, and its policies, grants
 * and FORCE live in 0003_athletes_access.sql, since drizzle-kit writes
 * neither grants nor the function the policies call.
 */
export const athletesSchema = pgSchema('athletes')

/*
 * Where a User becomes an Athlete, so it is the one table whose rows are
 * found by their User rather than by their Athlete.
 */
export const athletes = athletesSchema
  .table('athletes', {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull().unique(),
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
