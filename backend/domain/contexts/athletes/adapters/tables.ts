import type {
  EntitlementBilling,
  EntitlementKind,
  EntitlementStore,
  TrackingChoice,
} from '@repo/contracts'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import type { PreferredDay, Weekday } from '../domain/availability'
import type { ChosenSport, StrengthFocus } from '../domain/chosen-sports'
import type {
  HistoryFailure,
  HistoryKind,
  HistoryProvider,
} from '../domain/account-history'
import {
  INTERRUPTION_TYPES,
  RESTRICTIONS,
  type StillPossibleSport,
} from '../domain/interruption'

import {
  type ThresholdMeasure,
  THRESHOLD_SPORTS,
  type Zone,
} from '../domain/thresholds'

// Policies, grants and FORCE are in the _access migrations: drizzle-kit cannot write the function they call.
export const athletesSchema = pgSchema('athletes')

export const athletes = athletesSchema
  .table('athletes', {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull().unique(),
    // Fixed once made: no role is granted UPDATE on this table.
    synthetic: boolean('synthetic').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  })
  .enableRLS()

/*
 * A User whose account was just erased, so a request still carrying their
 * session cannot make them a new Athlete; forgotten a day later, long after
 * Clerk has deleted the User and their last session has run out.
 */
export const erasedUsers = athletesSchema
  .table('erased_users', {
    userId: text('user_id').primaryKey(),
    erasedAt: timestamp('erased_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  })
  .enableRLS()

export const athleteProfiles = athletesSchema
  .table(
    'athlete_profiles',
    {
      athleteId: uuid('athlete_id')
        .primaryKey()
        .references(() => athletes.id),
      createdAt: timestamp('created_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      restingHeartRate: integer('resting_heart_rate'),
      // As the Provider holds it, beside the Thresholds; null when it holds none.
      weightKilograms: doublePrecision('weight_kilograms'),
      // Null until the Thresholds were first copied from a Provider.
      thresholdsMirroredAt: timestamp('thresholds_mirrored_at', {
        withTimezone: true,
      }),
      // The IANA zone the phone last sent; null until one did, when the backend assumes any zone on Earth.
      timeZone: text('time_zone'),
      // Whether the Athlete let TrainWise learn how they use the app: granted or denied; null until they answered, which counts as denied.
      trackingChoice: text('tracking_choice').$type<TrackingChoice>(),
      trackingAnsweredAt: timestamp('tracking_answered_at', {
        withTimezone: true,
      }),
      trackingWording: smallint('tracking_wording'),
      // When the Athlete agreed to TrainWise using their training and health data; null until they did, which stops every import.
      healthDataAgreedAt: timestamp('health_data_agreed_at', {
        withTimezone: true,
      }),
      healthDataWording: smallint('health_data_wording'),
      // Whether the Coach may send what it needs to Anthropic; null until the Athlete answered, which counts as no.
      coachAgreed: boolean('coach_agreed'),
      coachAnsweredAt: timestamp('coach_answered_at', { withTimezone: true }),
      coachWording: smallint('coach_wording'),
    },
    (table) => [
      check(
        'athlete_profiles_tracking_choice',
        sql`${table.trackingChoice} in ('granted', 'denied', 'undetermined')`
      ),
    ]
  )
  .enableRLS()

export const availabilities = athletesSchema
  .table(
    'availabilities',
    {
      athleteId: uuid('athlete_id')
        .primaryKey()
        .references(() => athletes.id),
      // Whole minutes, since hours come in half-hour steps.
      minutesPerWeek: integer('minutes_per_week').notNull(),
      preferredDays: jsonb('preferred_days')
        .$type<readonly PreferredDay[]>()
        .notNull(),
      doubleDays: jsonb('double_days').$type<readonly Weekday[]>().notNull(),
      gymAccess: boolean('gym_access').notNull(),
    },
    (table) => [
      check(
        'availabilities_minutes_per_week',
        sql`${table.minutesPerWeek} between 30 and 2400 and ${table.minutesPerWeek} % 30 = 0`
      ),
    ]
  )
  .enableRLS()

// In the order of CHOSEN_SPORTS, as chooseSports stores them.
export const chosenSports = athletesSchema
  .table(
    'chosen_sports',
    {
      athleteId: uuid('athlete_id')
        .primaryKey()
        .references(() => athletes.id),
      sports: jsonb('sports').$type<readonly ChosenSport[]>().notNull(),
      strengthFocus: text('strength_focus')
        .$type<StrengthFocus>()
        .notNull()
        .default('lower body'),
    },
    (table) => [
      check(
        'chosen_sports_strength_focus',
        sql`${table.strengthFocus} in ('lower body', 'full body')`
      ),
    ]
  )
  .enableRLS()

// One row per Athlete, written whole by setCoachSettings; times are HH:MM on the phone's clock.
export const coachSettings = athletesSchema
  .table(
    'coach_settings',
    {
      athleteId: uuid('athlete_id')
        .primaryKey()
        .references(() => athletes.id),
      notifyProposals: boolean('notify_proposals').notNull(),
      notifyQuestions: boolean('notify_questions').notNull(),
      // Defaults to on, as every Athlete's Check-ins notified before the switch existed.
      notifyCheckIns: boolean('notify_check_ins').notNull().default(true),
      // Defaults to on, as Insights notify from the start.
      notifyInsights: boolean('notify_insights').notNull().default(true),
      // Defaults to on, as the Weekly Review notifies from the start.
      notifyWeeklyReview: boolean('notify_weekly_review')
        .notNull()
        .default(true),
      // Defaults to on, as a Workout Review notifies from the start.
      notifyWorkoutReviews: boolean('notify_workout_reviews')
        .notNull()
        .default(true),
      dailyReminder: boolean('daily_reminder').notNull(),
      reminderAt: text('reminder_at').notNull(),
      quietHours: boolean('quiet_hours').notNull(),
      quietFrom: text('quiet_from').notNull(),
      quietUntil: text('quiet_until').notNull(),
      lookAtActivities: boolean('look_at_activities').notNull(),
      prepareProposals: boolean('prepare_proposals').notNull(),
      /** When preparing Proposals was last turned off; a Threshold Proposal offered before stays. */
      proposalsOffAt: timestamp('proposals_off_at', { withTimezone: true }),
    },
    (table) => [
      check(
        'coach_settings_clock_times',
        sql`${table.reminderAt} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${table.quietFrom} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${table.quietUntil} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
      ),
    ]
  )
  .enableRLS()

export const interruptionType = athletesSchema.enum(
  'interruption_type',
  INTERRUPTION_TYPES
)

export const restriction = athletesSchema.enum('restriction', RESTRICTIONS)

// No notes column: an illness, injury or surgery is health data, so only its type and restriction are kept.
export const interruptions = athletesSchema
  .table(
    'interruptions',
    {
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id')
        .notNull()
        .references(() => athletes.id),
      type: interruptionType('type').notNull(),
      startsOn: date('starts_on', { mode: 'string' }).notNull(),
      // Null while it runs until cleared.
      endsOn: date('ends_on', { mode: 'string' }),
      restriction: restriction('restriction'),
      easeBack: boolean('ease_back').notNull().default(false),
      // Sports Still Possible, from STILL_POSSIBLE_SPORTS; empty plans nothing on its days.
      stillPossible: text('still_possible')
        .$type<StillPossibleSport>()
        .array()
        .notNull()
        .default(sql`'{}'::text[]`),
    },
    (table) => [
      index('interruptions_athlete_starts_on').on(
        table.athleteId,
        table.startsOn
      ),
      check(
        'interruptions_ends_after_start',
        sql`${table.endsOn} >= ${table.startsOn}`
      ),
      // The list mirrors MEDICAL_TYPES in domain/interruption.ts; change both together.
      check(
        'interruptions_medical_only',
        sql`${table.type} in ('illness', 'injury', 'surgery') or (${table.restriction} is null and ${table.endsOn} is not null)`
      ),
      // As text: a migration may not compare with an enum value added in the same transaction.
      check(
        'interruptions_ease_back_busy',
        sql`${table.type}::text = 'busy' or not ${table.easeBack}`
      ),
      check(
        'interruptions_still_possible_sports',
        sql`${table.stillPossible} <@ array['running', 'cycling']::text[]`
      ),
      // As text, like the check above; the list mirrors MEDICAL_TYPES.
      check(
        'interruptions_still_possible_not_medical',
        sql`${table.type}::text not in ('illness', 'injury', 'surgery') or cardinality(${table.stillPossible}) = 0`
      ),
    ]
  )
  .enableRLS()

export const thresholdSport = athletesSchema.enum(
  'threshold_sport',
  THRESHOLD_SPORTS
)

export const sportThresholds = athletesSchema
  .table(
    'sport_thresholds',
    {
      athleteId: uuid('athlete_id')
        .notNull()
        .references(() => athletes.id),
      sport: thresholdSport('sport').notNull(),
      thresholdPace: doublePrecision('threshold_pace'),
      thresholdPower: integer('threshold_power'),
      thresholdHeartRate: integer('threshold_heart_rate'),
      maxHeartRate: integer('max_heart_rate'),
      // Whole lists, as the Provider keeps them, since a Zone means nothing apart from its neighbours.
      paceZones: jsonb('pace_zones').$type<Zone[]>().notNull(),
      powerZones: jsonb('power_zones').$type<Zone[]>().notNull(),
      heartRateZones: jsonb('heart_rate_zones').$type<Zone[]>().notNull(),
      setAt: timestamp('set_at', { withTimezone: true }),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.sport] })]
  )
  .enableRLS()

// Only ever added to, by the mirror, so how each Threshold moved over the seasons stays.
export const thresholdHistory = athletesSchema
  .table(
    'threshold_history',
    {
      athleteId: uuid('athlete_id')
        .notNull()
        .references(() => athletes.id),
      sport: thresholdSport('sport').notNull(),
      measure: text('measure').$type<ThresholdMeasure>().notNull(),
      // In the measure's unit, as sport_thresholds holds it.
      value: doublePrecision('value').notNull(),
      setAt: timestamp('set_at', { withTimezone: true }).notNull(),
    },
    (table) => [
      primaryKey({
        columns: [table.athleteId, table.sport, table.measure, table.setAt],
      }),
      // The list mirrors THRESHOLD_MEASURES in domain/thresholds.ts; change both together.
      check(
        'threshold_history_measure',
        sql`${table.measure} in ('pace', 'power', 'heart rate')`
      ),
      check('threshold_history_value', sql`${table.value} > 0`),
    ]
  )
  .enableRLS()

// What happened to the Athlete's account, only ever added to, and deleted after HISTORY_DAYS.
export const accountHistory = athletesSchema
  .table(
    'account_history',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      athleteId: uuid('athlete_id')
        .notNull()
        .references(() => athletes.id),
      kind: text('kind').$type<HistoryKind>().notNull(),
      // Null when only the time TrainWise learned it is known.
      happenedAt: timestamp('happened_at', { withTimezone: true }),
      recordedAt: timestamp('recorded_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      provider: text('provider').$type<HistoryProvider>(),
      failure: text('failure').$type<HistoryFailure>(),
      deliveryDate: date('delivery_date', { mode: 'string' }),
    },
    (table) => [
      index('account_history_of_athlete').on(table.athleteId, table.recordedAt),
      index('account_history_recorded').on(table.recordedAt),
      uniqueIndex('account_history_sign_in')
        .on(table.athleteId, table.happenedAt)
        .where(sql`${table.kind} = 'signed in'`),
      // These lists mirror those in domain/account-history.ts; change both together.
      check(
        'account_history_kind',
        sql`${table.kind} in ('signed in', 'connection made', 'connection lost', 'connection removed', 'subscription started', 'subscription renewed', 'subscription plan changed', 'subscription renewal off', 'subscription renewal on', 'subscription ended', 'delivery sent', 'delivery failed')`
      ),
      check(
        'account_history_provider',
        sql`case when ${table.kind} like 'connection %' or ${table.kind} like 'delivery %' then ${table.provider} is not null and ${table.provider} in ('intervals.icu', 'hevy') else ${table.provider} is null end`
      ),
      check(
        'account_history_failure',
        sql`case when ${table.kind} = 'delivery failed' then ${table.failure} is not null and ${table.failure} in ('unreachable', 'no calendar access', 'not connected', 'routine limit') else ${table.failure} is null end`
      ),
      check(
        'account_history_delivery_date',
        sql`(${table.kind} like 'delivery %') = (${table.deliveryDate} is not null)`
      ),
      check(
        'account_history_happened',
        sql`${table.happenedAt} is not null or ${table.kind} like 'subscription %'`
      ),
    ]
  )
  .enableRLS()

/*
 * The Athlete's Export Token, at most one: only its SHA-256 fingerprint is
 * kept, so a copy of this table opens nothing, and the token is shown once.
 */
export const exportTokens = athletesSchema
  .table('export_tokens', {
    athleteId: uuid('athlete_id')
      .primaryKey()
      .references(() => athletes.id),
    // Hex, of the whole token; checked only within the Athlete the token names.
    tokenHash: text('token_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    // Moved on by renewing; a token past it opens nothing.
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // When an Export it opened was last answered, so the Athlete can see a token they did not use.
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  })
  .enableRLS()

/*
 * What RevenueCat last said of the Athlete's subscription, at most one row
 * each. A row without access is read again every night, so one exists from
 * RevenueCat's first webhook about the Athlete, before anything was read.
 */
export const entitlements = athletesSchema
  .table(
    'entitlements',
    {
      athleteId: uuid('athlete_id')
        .primaryKey()
        .references(() => athletes.id),
      // As RevenueCat last said; access also needs ends_at to be still to come.
      active: boolean('active').notNull().default(false),
      // Null while active only for one with no end.
      endsAt: timestamp('ends_at', { withTimezone: true }),
      // The end of the last period the store was paid for, a grace period or granted days left out; null when nothing was bought.
      storePeriodEndsAt: timestamp('store_period_ends_at', {
        withTimezone: true,
      }),
      kind: text('kind').$type<EntitlementKind>(),
      // RevenueCat's own ID of the product, not the store's; null for a granted one.
      productId: text('product_id'),
      store: text('store').$type<EntitlementStore>(),
      billing: text('billing').$type<EntitlementBilling>(),
      renews: boolean('renews').notNull().default(false),
      // Set, never cleared: RevenueCat's API shows a trial only while it runs.
      hadTrial: boolean('had_trial').notNull().default(false),
      // When RevenueCat was asked, so an answer that arrives late never replaces a newer one.
      readAt: timestamp('read_at', { withTimezone: true }),
    },
    (table) => [
      check(
        'entitlements_kind',
        sql`${table.kind} in ('trial', 'paid', 'grace period', 'granted')`
      ),
      check(
        'entitlements_store',
        sql`${table.store} in ('app store', 'play store', 'other')`
      ),
      check(
        'entitlements_billing',
        sql`${table.billing} in ('monthly', 'yearly')`
      ),
    ]
  )
  .enableRLS()
