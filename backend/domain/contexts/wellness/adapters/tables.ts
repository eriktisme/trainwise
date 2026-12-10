import {
  boolean,
  date,
  doublePrecision,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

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
