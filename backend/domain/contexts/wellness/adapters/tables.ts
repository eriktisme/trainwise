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

import type {
  CheckInQuestion,
  DoubtfulPart,
  Readiness,
  ReadinessInput,
} from '@/domain/engine'

import type { StoredAnswer } from '../app/check-ins'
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

/**
 * Whether the Athlete was asked a Check-in on a day, and their answers, as
 * their own account apart from what was measured. A day asked nothing keeps
 * a row with no questions, so each day is decided once.
 */
export const checkIns = wellnessSchema
  .table(
    'check_ins',
    {
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      // The Athlete's local date it is for, and the last day it may be answered.
      day: date('day').notNull(),
      // Empty when nothing was asked.
      questions: jsonb('questions')
        .$type<readonly CheckInQuestion[]>()
        .notNull(),
      doubts: jsonb('doubts').$type<readonly DoubtfulPart[]>().notNull(),
      answers: jsonb('answers')
        .$type<readonly StoredAnswer[]>()
        .notNull()
        .default([]),
      // The Pain Report soreness that hurts made, last; planning keeps it.
      painId: uuid('pain_id'),
      engineVersion: text('engine_version').notNull(),
      decidedAt: timestamp('decided_at', { withTimezone: true }).notNull(),
      answeredAt: timestamp('answered_at', { withTimezone: true }),
    },
    (table) => [
      primaryKey({
        name: 'check_ins_pkey',
        columns: [table.athleteId, table.day],
      }),
    ]
  )
  .enableRLS()
