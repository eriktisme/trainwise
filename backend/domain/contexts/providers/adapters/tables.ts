import {
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import { PROVIDERS } from '../domain/connection'

// Grants, policies and FORCE are in 0012_providers_access.sql, which drizzle-kit cannot write.
export const providersSchema = pgSchema('providers')

export const provider = providersSchema.enum('provider', PROVIDERS)

export const connections = providersSchema
  .table(
    'connections',
    {
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      provider: provider('provider').notNull(),
      providerAthleteId: text('provider_athlete_id').notNull(),
      scope: text('scope').notNull(),
      // Sealed with the Worker's key, so the database alone never hands out a token.
      sealedAccessToken: text('sealed_access_token').notNull(),
      connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.provider] })]
  )
  .enableRLS()
