import { boolean, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// Policies, grants and FORCE are in 0003_athletes_access.sql: drizzle-kit cannot write the function they call.
export const athletesSchema = pgSchema('athletes')

export const athletes = athletesSchema
  .table('athletes', {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull().unique(),
    // Set when the Athlete is made and never changed: no role is granted UPDATE.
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
