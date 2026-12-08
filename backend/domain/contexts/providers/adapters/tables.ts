import {
  index,
  integer,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import { PROVIDERS } from '../domain/connection'
import { IMPORT_STATUSES } from '../domain/import'

// Grants, policies and FORCE are in the providers_access and imports_access migrations, which drizzle-kit cannot write.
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
      // Set once Intervals.icu refused the token; nothing calls it again until the Athlete connects again.
      lostAt: timestamp('lost_at', { withTimezone: true }),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.provider] }),
      // A webhook names the Athlete's Intervals.icu ID, which may be connected to several Athletes.
      index('connections_provider_athlete').on(
        table.provider,
        table.providerAthleteId
      ),
    ]
  )
  .enableRLS()

export const importStatus = providersSchema.enum(
  'import_status',
  IMPORT_STATUSES
)

// One per Athlete and Provider: connecting again starts a new Import in its place.
export const imports = providersSchema
  .table(
    'imports',
    {
      athleteId: uuid('athlete_id').notNull(),
      provider: provider('provider').notNull(),
      // The Connection it runs for, so an Import outlived by a newer Connection stops.
      connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
      status: importStatus('status').notNull(),
      activities: integer('activities').notNull().default(0),
      // The last page counted in, so a page that runs again is not counted twice.
      pages: integer('pages').notNull().default(0),
      // When it started or last counted a page, so the sweep can find one that stopped moving.
      advancedAt: timestamp('advanced_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      finishedAt: timestamp('finished_at', { withTimezone: true }),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.provider] })]
  )
  .enableRLS()
