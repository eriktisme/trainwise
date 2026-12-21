import { pgSchema, text, timestamp } from 'drizzle-orm/pg-core'

// Its role, grants, policies and FORCE are in the season_log_access migration, which drizzle-kit cannot write.
export const seasonLogSchema = pgSchema('season_log')

// Who asked for the season log from the waitlist form, and when: the record of their consent, until they unsubscribe.
export const seasonLogSubscribers = seasonLogSchema
  .table('subscribers', {
    email: text('email').primaryKey(),
    subscribedAt: timestamp('subscribed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  })
  .enableRLS()
