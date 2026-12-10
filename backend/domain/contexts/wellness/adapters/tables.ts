import {
  boolean,
  date,
  doublePrecision,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import type { Readiness, ReadinessInput } from '@/domain/engine'

import { MEASURES } from '../domain/wellness'

// Grants, policies and FORCE are in the wellness_access migration, which drizzle-kit cannot write.
export const wellnessSchema = pgSchema('wellness')

export const measure = wellnessSchema.enum('measure', MEASURES)

/** One measure of one day of an Athlete's Wellness, from one Provider. */
export const measures = wellnessSchema
  .table(
    'measures',
    {
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      provider: text('provider').notNull(),
      // The Athlete's account at the Provider, so connecting another account removes this one's.
      account: text('account').notNull(),
      // The Athlete's local date; a night's sleep is the day they woke on.
      day: date('day').notNull(),
      measure: measure('measure').notNull(),
      // As the Provider sent it, never rounded or clamped.
      value: doublePrecision('value').notNull(),
      unit: text('unit').notNull(),
      plausible: boolean('plausible').notNull(),
      // When TrainWise stored this value; a repeat that changes nothing leaves it.
      changedAt: timestamp('changed_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      primaryKey({
        name: 'measures_pkey',
        columns: [table.athleteId, table.provider, table.day, table.measure],
      }),
    ]
  )
  .enableRLS()

/**
 * When the newest fetch from a Provider that was stored was sent, per
 * Athlete. Each write holds it FOR UPDATE, so an older fetch committing late
 * never overwrites or removes what a newer one stored.
 */
export const fetches = wellnessSchema
  .table(
    'fetches',
    {
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      provider: text('provider').notNull(),
      fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
    },
    (table) => [
      primaryKey({
        name: 'fetches_pkey',
        columns: [table.athleteId, table.provider],
      }),
    ]
  )
  .enableRLS()

/**
 * The Athlete's Readiness of each day, as the Training Engine judged it last,
 * with the engine version and the input it read, so a judgement can always be
 * explained and worked out again.
 */
export const readiness = wellnessSchema
  .table(
    'readiness',
    {
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      // The Athlete's local date it is for.
      day: date('day').notNull(),
      engineVersion: text('engine_version').notNull(),
      engineInput: jsonb('engine_input').$type<ReadinessInput>().notNull(),
      // SHA-256 of the input's JSON, so a read compares it without loading the input.
      engineInputHash: text('engine_input_hash').notNull(),
      readiness: jsonb('readiness').$type<Readiness>().notNull(),
      workedOutAt: timestamp('worked_out_at', { withTimezone: true }).notNull(),
    },
    (table) => [
      primaryKey({
        name: 'readiness_pkey',
        columns: [table.athleteId, table.day],
      }),
    ]
  )
  .enableRLS()
