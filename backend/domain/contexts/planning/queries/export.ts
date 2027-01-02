import { sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'
import type {
  ForecastConfidence,
  Reason,
  ResultRange,
  SeasonPlan,
  TargetForecast,
  Workout,
} from '@/domain/engine'

import {
  forecasts,
  goalEvents,
  proposalAnswers,
  proposals,
  seasonPlanVersions,
  thresholdProposalAnswers,
} from '../adapters/tables'
import type { WorkoutChange } from '../domain/proposal'
import { keyedWorkoutsOf } from '../domain/workouts'

/*
 * What the Export reads of planning, for a range of the Athlete's days:
 * only reads, and only the parts of each record the Export shows, never the
 * inputs a decision was checked against. A day of a moment is the Athlete's
 * own, in `timeZone`, or UTC with none.
 */

export type ProposalAnswer = 'approved' | 'declined' | 'withdrawn'

/** A Proposal drafted in the range, each change with the Workout it found, and its answer. */
export interface ProposalOfRange {
  readonly id: string
  readonly draftedAt: Date
  readonly reasons: readonly Reason[]
  readonly changes: readonly {
    readonly before: Workout | null
    readonly after: Workout | null
  }[]
  readonly answer: ProposalAnswer | null
  readonly answeredAt: Date | null
}

interface ProposalRow extends Record<string, unknown> {
  readonly id: string
  readonly drafted_against_id: string
  readonly drafted_at: Date
  readonly reasons: readonly Reason[]
  readonly changes: readonly WorkoutChange[]
  readonly answer: ProposalAnswer | null
  readonly answered_at: Date | null
}

const dayOf = (column: unknown, timeZone: string | null) =>
  sql`(${column} at time zone ${timeZone ?? 'UTC'})::date`

/*
 * The Workouts of a Version on the days named, in the plan's order, as a
 * plan of their own: a key counts places on its own day only, so these are
 * keyed as the whole plan keys them, without reading the whole plan.
 */
const workoutsOn = async (
  { tx, athleteId }: AthleteScope,
  versionId: string,
  days: readonly string[]
): Promise<Map<string, Workout>> => {
  const { rows } = await tx.execute<{ readonly workout: Workout }>(sql`
    select w.workout
    from ${seasonPlanVersions} v,
      jsonb_array_elements(v.plan->'phases') with ordinality p(phase, p_at),
      jsonb_array_elements(p.phase->'weeks') with ordinality k(week, k_at),
      jsonb_array_elements(k.week->'workouts') with ordinality w(workout, w_at)
    where v.id = ${versionId} and v.athlete_id = ${athleteId}
      and w.workout->>'date' in (select jsonb_array_elements_text(${JSON.stringify(days)}::jsonb))
    order by p.p_at, k.k_at, w.w_at
  `)
  const plan = {
    phases: [{ weeks: [{ workouts: rows.map(({ workout }) => workout) }] }],
  } as unknown as SeasonPlan
  return new Map(
    keyedWorkoutsOf(plan).map(({ key, workout }) => [key, workout])
  )
}

/** Every Proposal drafted on a day from `from` to `to`, oldest first, each with its answer, if any. */
export const proposalsDraftedBetween = async (
  athlete: AthleteScope,
  from: string,
  to: string,
  timeZone: string | null
): Promise<ProposalOfRange[]> => {
  const drafted = dayOf(sql`p.drafted_at`, timeZone)
  const { rows } = await athlete.tx.execute<ProposalRow>(sql`
    select p.id, p.drafted_against_id, p.drafted_at, p.reasons, p.changes, a.answer, a.answered_at
    from ${proposals} p
    left join ${proposalAnswers} a on a.proposal_id = p.id and a.athlete_id = p.athlete_id
    where p.athlete_id = ${athlete.athleteId} and ${drafted} between ${from} and ${to}
    order by p.drafted_at, p.id
  `)
  // A Workout's key starts with its day.
  const daysOf = new Map<string, Set<string>>()
  for (const row of rows)
    for (const { before } of row.changes)
      if (before !== null)
        daysOf
          .set(
            row.drafted_against_id,
            daysOf.get(row.drafted_against_id) ?? new Set()
          )
          .get(row.drafted_against_id)
          ?.add(before.slice(0, 10))
  const found = new Map<string, Map<string, Workout>>()
  for (const [versionId, days] of daysOf)
    found.set(versionId, await workoutsOn(athlete, versionId, [...days]))
  return rows.map((row) => ({
    id: row.id,
    draftedAt: new Date(row.drafted_at),
    reasons: row.reasons,
    changes: row.changes.map(({ before, after }) => ({
      before:
        before === null
          ? null
          : (found.get(row.drafted_against_id)?.get(before) ?? null),
      after,
    })),
    answer: row.answer,
    answeredAt: row.answered_at === null ? null : new Date(row.answered_at),
  }))
}

/** A Threshold Proposal the Athlete answered on a day of the range. */
export interface ThresholdAnswerOfRange {
  readonly id: string
  readonly sport: string
  readonly measure: string
  /** Null for a first Threshold. */
  readonly current: number | null
  readonly proposed: number
  readonly evidenceThrough: string
  readonly answer: ProposalAnswer
  readonly answeredAt: Date
}

/** Every Threshold Proposal answered on a day from `from` to `to`, oldest first. */
export const thresholdAnswersBetween = async (
  { tx, athleteId }: AthleteScope,
  from: string,
  to: string,
  timeZone: string | null
): Promise<ThresholdAnswerOfRange[]> => {
  const { rows } = await tx.execute<{
    readonly proposal_id: string
    readonly sport: string
    readonly measure: string
    readonly current: number | null
    readonly proposed: number
    readonly evidence_through: string
    readonly answer: ProposalAnswer
    readonly answered_at: Date
  }>(sql`
    select t.proposal_id, t.sport, t.measure, t.current, t.proposed, t.evidence_through::text, t.answer, t.answered_at
    from ${thresholdProposalAnswers} t
    where t.athlete_id = ${athleteId} and ${dayOf(sql`t.answered_at`, timeZone)} between ${from} and ${to}
    order by t.answered_at, t.proposal_id
  `)
  return rows.map((row) => ({
    id: row.proposal_id,
    sport: row.sport,
    measure: row.measure,
    current: row.current,
    proposed: row.proposed,
    evidenceThrough: row.evidence_through,
    answer: row.answer,
    answeredAt: new Date(row.answered_at),
  }))
}

/** How a Goal Event's Forecast stood at the end of one week, with how likely each Target was. */
export interface ForecastWeekOfRange {
  readonly weekOf: string
  readonly day: string
  readonly confidence: ForecastConfidence
  readonly today: ResultRange | null
  readonly onTheDay: ResultRange | null
  readonly targets: readonly Pick<TargetForecast, 'which' | 'outlook'>[]
}

/** A Goal Event as the Athlete set it, with its weekly Forecasts of the range, oldest first. */
export interface GoalEventOfRange {
  readonly id: string
  readonly name: string
  readonly date: string
  readonly sport: 'running' | 'cycling'
  readonly distanceMeters: number
  readonly priority: 'A' | 'B' | 'C'
  readonly minimumTargetSeconds: number | null
  readonly stretchTargetSeconds: number | null
  readonly forecasts: readonly ForecastWeekOfRange[]
}

/**
 * Each Goal Event on a day from `from` to `to`, or with a Forecast kept for
 * a week of it, soonest first. A Goal Event keeps its Forecasts until a week
 * after its day, so one long past has its own and none of its history.
 */
export const goalEventsForecastBetween = async (
  { tx, athleteId }: AthleteScope,
  from: string,
  to: string
): Promise<GoalEventOfRange[]> => {
  const { rows: events } = await tx.execute<{
    readonly id: string
    readonly name: string
    readonly date: string
    readonly sport: 'running' | 'cycling'
    readonly distance_meters: number
    readonly priority: 'A' | 'B' | 'C'
    readonly minimum_target_seconds: number | null
    readonly stretch_target_seconds: number | null
  }>(sql`
    select g.id, g.name, g.date::text, g.sport, g.distance_meters, g.priority, g.minimum_target_seconds, g.stretch_target_seconds
    from ${goalEvents} g
    where g.athlete_id = ${athleteId} and g.removed_at is null
      and (g.date between ${from} and ${to}
        or exists (select 1 from ${forecasts} f where f.athlete_id = g.athlete_id and f.goal_event_id = g.id
          and f.week_of between ${from} and ${to}))
    order by g.date, g.id
  `)
  const { rows: weeks } = await tx.execute<{
    readonly goal_event_id: string
    readonly week_of: string
    readonly day: string
    readonly confidence: ForecastConfidence
    readonly today: ResultRange | null
    readonly on_the_day: ResultRange | null
    readonly targets: readonly TargetForecast[] | null
  }>(sql`
    select f.goal_event_id, f.week_of::text, f.day::text, f.forecast->>'confidence' as confidence,
      f.forecast->'today' as today, f.forecast->'onTheDay' as on_the_day, f.forecast->'targets' as targets
    from ${forecasts} f
    where f.athlete_id = ${athleteId} and f.week_of between ${from} and ${to}
    order by f.goal_event_id, f.week_of
  `)
  return events.map((event) => ({
    id: event.id,
    name: event.name,
    date: event.date,
    sport: event.sport,
    distanceMeters: event.distance_meters,
    priority: event.priority,
    minimumTargetSeconds: event.minimum_target_seconds,
    stretchTargetSeconds: event.stretch_target_seconds,
    forecasts: weeks
      .filter(({ goal_event_id }) => goal_event_id === event.id)
      .map((week) => ({
        weekOf: week.week_of,
        day: week.day,
        confidence: week.confidence,
        today: week.today,
        onTheDay: week.on_the_day,
        targets: (week.targets ?? []).map(({ which, outlook }) => ({
          which,
          outlook,
        })),
      })),
  }))
}
