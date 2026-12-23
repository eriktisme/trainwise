import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgSchema,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import { PROVIDERS } from '../domain/connection'
import { DELIVERY_FAILURES, DELIVERY_STATUSES } from '../domain/delivery'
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
      // Hevy's access token lasts an hour and each refresh token works once; Intervals.icu's never expires, so both stay null.
      sealedRefreshToken: text('sealed_refresh_token'),
      expiresAt: timestamp('expires_at', { withTimezone: true }),
      // Set while one job refreshes, so no other spends the same single-use refresh token.
      refreshingUntil: timestamp('refreshing_until', { withTimezone: true }),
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

export const deliveryStatus = providersSchema.enum(
  'delivery_status',
  DELIVERY_STATUSES
)

export const deliveryFailure = providersSchema.enum(
  'delivery_failure',
  DELIVERY_FAILURES
)

// One per Workout sent to a Provider, by its day and place that day, so sending it again updates the same event.
export const deliveries = providersSchema
  .table(
    'deliveries',
    {
      athleteId: uuid('athlete_id').notNull(),
      provider: provider('provider').notNull(),
      key: text('key').notNull(),
      date: date('date', { mode: 'string' }).notNull(),
      status: deliveryStatus('status').notNull(),
      failure: deliveryFailure('failure'),
      eventId: text('event_id'),
      content: text('content'),
      updatedAt: timestamp('updated_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.provider, table.key] }),
    ]
  )
  .enableRLS()

// The one run sending to a Provider for an Athlete, and until when, so two never interleave; apart from the Connection, which an Import holds FOR SHARE while it fetches a page, so a lease there would wait for it.
export const deliveryLeases = providersSchema
  .table(
    'delivery_leases',
    {
      athleteId: uuid('athlete_id').notNull(),
      provider: provider('provider').notNull(),
      lease: uuid('lease'),
      // The Connection it was taken on, so a new one never waits for it.
      connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
      until: timestamp('until', { withTimezone: true }),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.provider] })]
  )
  .enableRLS()

// One per Athlete erased while Intervals.icu did not answer, until their token is revoked there. No athlete_id: it names no one, and only the Worker's key opens the rest.
export const revocations = providersSchema
  .table('revocations', {
    id: uuid('id').primaryKey(),
    sealed: text('sealed').notNull(),
    // The day alone, since the exact time is also when the User was remembered as erased.
    keptOn: date('kept_on', { mode: 'string' })
      .notNull()
      .default(sql`current_date`),
    // Hourly runs that have tried it, this one included.
    passes: smallint('passes').notNull().default(0),
  })
  .enableRLS()

// One per routine TrainWise keeps in the Athlete's Hevy folder, by its place there, so a retry updates it rather than making another.
export const hevyRoutines = providersSchema
  .table(
    'hevy_routines',
    {
      athleteId: uuid('athlete_id').notNull(),
      slot: smallint('slot').notNull(),
      routineId: text('routine_id').notNull(),
      folderId: bigint('folder_id', { mode: 'number' }).notNull(),
      // What it last sent there, so an unchanged routine is not sent again.
      content: text('content'),
      updatedAt: timestamp('updated_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.slot] })]
  )
  .enableRLS()

// The Athlete's Exercise List, a copy of Hevy's `GET /v1/exercise_templates` for their account, replaced whole on each read.
export const hevyExercises = providersSchema
  .table(
    'hevy_exercises',
    {
      athleteId: uuid('athlete_id').notNull(),
      // Hevy's `id`: eight hex digits for a built-in exercise, a UUID for one of the Athlete's own.
      exerciseTemplateId: text('exercise_template_id').notNull(),
      title: text('title').notNull(),
      type: text('type').notNull(),
      primaryMuscleGroup: text('primary_muscle_group').notNull(),
      secondaryMuscleGroups: text('secondary_muscle_groups').array().notNull(),
      equipment: text('equipment').notNull(),
      isCustom: boolean('is_custom').notNull(),
      fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.exerciseTemplateId] }),
    ]
  )
  .enableRLS()
