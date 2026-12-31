import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

import type { ExerciseEdit } from '@repo/strength'

import type { ExerciseMarkKind } from '../domain/exercise-marks'

import type {
  Exercise,
  Forecast,
  PlanInput,
  Reason,
  SeasonPlan,
  ThresholdsInput,
} from '@/domain/engine'

import type { StoredForecastInput } from '../domain/forecast'
import type { ForecastAtJudgement } from '../domain/kept-week'
import {
  COURSE_TYPES,
  GOAL_EVENT_SPORTS,
  PRIORITIES,
} from '../domain/goal-event'
import { PAIN_AREAS, PAIN_SEVERITIES } from '../domain/pain'
import type { WorkoutChange } from '../domain/proposal'

// Grants, policies and FORCE are in the planning_access, season_plan_versions_access, proposals_access, pain_reports_access, threshold_proposal_answers_access, forecasts_access, kept_weeks_access and exercise_changes_access migrations, which drizzle-kit cannot write.
export const planningSchema = pgSchema('planning')

export const goalEventSport = planningSchema.enum(
  'goal_event_sport',
  GOAL_EVENT_SPORTS
)

export const priority = planningSchema.enum('priority', PRIORITIES)

export const courseType = planningSchema.enum('course_type', COURSE_TYPES)

export const goalEvents = planningSchema
  .table(
    'goal_events',
    {
      id: uuid('id').primaryKey(),
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      name: text('name').notNull(),
      date: date('date', { mode: 'string' }).notNull(),
      sport: goalEventSport('sport').notNull(),
      distanceMeters: integer('distance_meters').notNull(),
      // The course's total climbing, which outweighs its type; null while not given.
      climbingMeters: integer('climbing_meters'),
      // How hilly the course is, as the Athlete gave it; null while not given.
      courseType: courseType('course_type'),
      priority: priority('priority').notNull(),
      // Null when the minimum Target is simply finishing.
      minimumTargetSeconds: integer('minimum_target_seconds'),
      // Null when there is no stretch Target.
      stretchTargetSeconds: integer('stretch_target_seconds'),
      createdAt: timestamp('created_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      // No longer written, since removing deletes the row; dropped once no live Worker marks one, by a migration that first deletes any row marked during a deploy.
      removedAt: timestamp('removed_at', { withTimezone: true }),
    },
    (table) => [
      index('goal_events_athlete_date').on(table.athleteId, table.date),
      check('goal_events_name_not_blank', sql`btrim(${table.name}) <> ''`),
      check('goal_events_distance_positive', sql`${table.distanceMeters} > 0`),
      check(
        'goal_events_climbing_not_negative',
        sql`${table.climbingMeters} >= 0`
      ),
      check(
        'goal_events_minimum_target_positive',
        sql`${table.minimumTargetSeconds} > 0`
      ),
      check(
        'goal_events_stretch_target_harder',
        sql`${table.stretchTargetSeconds} > 0 and ${table.stretchTargetSeconds} < coalesce(${table.minimumTargetSeconds}, 2147483647)`
      ),
    ]
  )
  .enableRLS()

// Only ever added, never changed, so any decision can be replayed from its input and engine version.
export const seasonPlanVersions = planningSchema
  .table(
    'season_plan_versions',
    {
      id: uuid('id').primaryKey(),
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      // The Version current when it was drafted; null when none was.
      basedOnId: uuid('based_on_id'),
      engineVersion: text('engine_version').notNull(),
      engineInput: jsonb('engine_input').$type<PlanInput>().notNull(),
      plan: jsonb('plan').$type<SeasonPlan>().notNull(),
      // The Athlete's today up to which approving a Draft kept the days planned; null on any other Version.
      keptUntil: date('kept_until', { mode: 'string' }),
      draftedAt: timestamp('drafted_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('season_plan_versions_athlete_drafted_at').on(
        table.athleteId,
        table.draftedAt
      ),
      // What an approval's foreign key names, so it can only approve its own Athlete's Version.
      unique('season_plan_versions_id_athlete').on(table.id, table.athleteId),
    ]
  )
  .enableRLS()

// The current Season Plan is the Version approved last; approving adds a row and changes none.
export const seasonPlanApprovals = planningSchema
  .table(
    'season_plan_approvals',
    {
      versionId: uuid('version_id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      approvedAt: timestamp('approved_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('season_plan_approvals_athlete_approved_at').on(
        table.athleteId,
        table.approvedAt
      ),
      // A foreign key check reads past row-level security, so it names the Athlete as well.
      foreignKey({
        name: 'season_plan_approvals_version',
        columns: [table.versionId, table.athleteId],
        foreignColumns: [seasonPlanVersions.id, seasonPlanVersions.athleteId],
      }),
    ]
  )
  .enableRLS()

// A Draft the Athlete declined, which is no longer offered; declining adds a row and changes none.
export const seasonPlanDeclines = planningSchema
  .table(
    'season_plan_declines',
    {
      versionId: uuid('version_id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      declinedAt: timestamp('declined_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('season_plan_declines_athlete').on(table.athleteId),
      // A foreign key check reads past row-level security, so it names the Athlete as well.
      foreignKey({
        name: 'season_plan_declines_version',
        columns: [table.versionId, table.athleteId],
        foreignColumns: [seasonPlanVersions.id, seasonPlanVersions.athleteId],
      }),
    ]
  )
  .enableRLS()

// Only ever added, never changed: approving or declining one adds its answer.
export const proposals = planningSchema
  .table(
    'proposals',
    {
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      draftedAgainstId: uuid('drafted_against_id').notNull(),
      engineVersion: text('engine_version').notNull(),
      engineInput: jsonb('engine_input').$type<PlanInput>().notNull(),
      changes: jsonb('changes').$type<readonly WorkoutChange[]>().notNull(),
      reasons: jsonb('reasons').$type<readonly Reason[]>().notNull(),
      draftedAt: timestamp('drafted_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('proposals_athlete_drafted_at').on(
        table.athleteId,
        table.draftedAt
      ),
      unique('proposals_id_athlete').on(table.id, table.athleteId),
      foreignKey({
        name: 'proposals_drafted_against',
        columns: [table.draftedAgainstId, table.athleteId],
        foreignColumns: [seasonPlanVersions.id, seasonPlanVersions.athleteId],
      }),
    ]
  )
  .enableRLS()

export const proposalAnswer = planningSchema.enum('proposal_answer', [
  'approved',
  'declined',
  'withdrawn',
])

export const proposalAnswers = planningSchema
  .table(
    'proposal_answers',
    {
      proposalId: uuid('proposal_id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      answer: proposalAnswer('answer').notNull(),
      // The Version approving made; null for a decline.
      versionId: uuid('version_id'),
      answeredAt: timestamp('answered_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      foreignKey({
        name: 'proposal_answers_proposal',
        columns: [table.proposalId, table.athleteId],
        foreignColumns: [proposals.id, proposals.athleteId],
      }),
      foreignKey({
        name: 'proposal_answers_version',
        columns: [table.versionId, table.athleteId],
        foreignColumns: [seasonPlanVersions.id, seasonPlanVersions.athleteId],
      }),
      check(
        'proposal_answers_version_when_approved',
        sql`(${table.answer} = 'approved') = (${table.versionId} is not null)`
      ),
    ]
  )
  .enableRLS()

export const painArea = planningSchema.enum('pain_area', PAIN_AREAS)

export const painSeverity = planningSchema.enum(
  'pain_severity',
  PAIN_SEVERITIES
)

// Health data in closed choices only, apart from what was measured; reporting pain again adds a row and changes none.
export const painReports = planningSchema
  .table(
    'pain_reports',
    {
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      reportedOn: date('reported_on', { mode: 'string' }).notNull(),
      area: painArea('area').notNull(),
      severity: painSeverity('severity').notNull(),
      changesMovement: boolean('changes_movement').notNull(),
      reportedAt: timestamp('reported_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('pain_reports_athlete_reported_on').on(
        table.athleteId,
        table.reportedOn
      ),
    ]
  )
  .enableRLS()

/*
 * The answers to Threshold Proposals, only ever added. A Threshold Proposal
 * is worked out afresh from recent Activities, so only what was answered,
 * and the input it was worked out from, is kept.
 */
export const thresholdProposalAnswers = planningSchema
  .table(
    'threshold_proposal_answers',
    {
      proposalId: uuid('proposal_id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      sport: text('sport').notNull(),
      measure: text('measure').notNull(),
      // Null for a first threshold power, which moved from nothing.
      current: doublePrecision('current'),
      proposed: doublePrecision('proposed').notNull(),
      // The day of its newest evidence, before which no Activity makes it proposed again.
      evidenceThrough: date('evidence_through', { mode: 'string' }).notNull(),
      answer: proposalAnswer('answer').notNull(),
      engineVersion: text('engine_version').notNull(),
      engineInput: jsonb('engine_input').$type<ThresholdsInput>().notNull(),
      answeredAt: timestamp('answered_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index('threshold_proposal_answers_athlete').on(
        table.athleteId,
        table.sport,
        table.measure
      ),
    ]
  )
  .enableRLS()

/*
 * Each Goal Event's Forecast, one a week, the last worked out in it, so
 * its history over the season stays. Each keeps the engine version and the
 * input it was worked out from, its Season Plan named by the Version, which
 * never changes, so it can be replayed. An input is tens of kilobytes for a
 * year of Activities; sharing one between Goal Events would save space only
 * for an Athlete with several, for a second table to keep, grant and erase.
 */
export const forecasts = planningSchema
  .table(
    'forecasts',
    {
      athleteId: uuid('athlete_id').notNull(),
      // No foreign key, so deleting a Goal Event deletes its Forecasts in the open, under the same grants.
      goalEventId: uuid('goal_event_id').notNull(),
      // The Monday of the week it stands for; the week's last worked out replaces the one before.
      weekOf: date('week_of', { mode: 'string' }).notNull(),
      // The Athlete's own day it was worked out for.
      day: date('day', { mode: 'string' }).notNull(),
      engineVersion: text('engine_version').notNull(),
      engineInput: jsonb('engine_input').$type<StoredForecastInput>().notNull(),
      // Null when no Season Plan was approved.
      seasonPlanVersionId: uuid('season_plan_version_id'),
      forecast: jsonb('forecast').$type<Forecast>().notNull(),
      workedOutAt: timestamp('worked_out_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      primaryKey({
        columns: [table.athleteId, table.goalEventId, table.weekOf],
      }),
      check(
        'forecasts_day_in_week',
        sql`date_trunc('week', ${table.day}::timestamp)::date = ${table.weekOf}`
      ),
    ]
  )
  .enableRLS()

/*
 * Whether the Athlete kept each Week, judged once when it closed and never
 * changed, with the Training Load planned and done it rests on, which never
 * leaves TrainWise.
 */
export const keptWeeks = planningSchema
  .table(
    'kept_weeks',
    {
      athleteId: uuid('athlete_id').notNull(),
      // The Monday the Week starts on.
      weekOf: date('week_of', { mode: 'string' }).notNull(),
      kept: boolean('kept').notNull(),
      plannedLoad: doublePrecision('planned_load').notNull(),
      doneLoad: doublePrecision('done_load').notNull(),
      // Each Goal Event's range of today when judged, for the Weekly Review; null for a Week judged before it was kept.
      forecasts: jsonb('forecasts').$type<readonly ForecastAtJudgement[]>(),
      judgedAt: timestamp('judged_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.weekOf] }),
      check(
        'kept_weeks_monday',
        sql`date_trunc('week', ${table.weekOf}::timestamp)::date = ${table.weekOf}`
      ),
    ]
  )
  .enableRLS()

/*
 * The Athlete's own change to one strength Workout's Exercises, applied at
 * once with no Proposal, by the Workout's ID, so it holds in a later Version
 * that plans the same Workout on the same day and place.
 */
export const exerciseChanges = planningSchema
  .table(
    'exercise_changes',
    {
      athleteId: uuid('athlete_id').notNull(),
      workoutId: uuid('workout_id').notNull(),
      // The Workout's day, so an Update sends only the changes of the days it shows.
      date: date('date', { mode: 'string' }).notNull(),
      // The Exercises as planned when changed, so a Version that plans them otherwise drops the change.
      base: text('base').notNull(),
      edits: jsonb('edits').$type<readonly ExerciseEdit[]>().notNull(),
      changed: jsonb('changed').$type<readonly Exercise[]>().notNull(),
      trainingLoad: doublePrecision('training_load').notNull(),
      changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.workoutId] })]
  )
  .enableRLS()

export const exerciseMarks = planningSchema
  .table(
    'exercise_marks',
    {
      athleteId: uuid('athlete_id').notNull(),
      hevyTemplateId: text('hevy_template_id').notNull(),
      mark: text('mark').$type<ExerciseMarkKind>().notNull(),
      // As the Exercise List had it when marked, so a plan can size it without the List, which another context owns.
      title: text('title').notNull(),
      type: text('type').notNull(),
      primaryMuscleGroup: text('primary_muscle_group').notNull(),
      equipment: text('equipment').notNull(),
      markedAt: timestamp('marked_at', { withTimezone: true }).notNull(),
      // False while Hevy is disconnected, so the marks are kept but plan nothing.
      inUse: boolean('in_use').notNull().default(true),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.hevyTemplateId] }),
    ]
  )
  .enableRLS()
