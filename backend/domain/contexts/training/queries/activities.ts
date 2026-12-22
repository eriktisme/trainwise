import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type {
  Activity,
  ActivityBests,
  ActivityExercise,
  ActivityMeasures,
  BestEffort,
  HeartRatePace,
  TimeInZones,
  PowerCurvePoint,
} from '../domain/activity'
import type { Comparison } from '../domain/comparison'
import type { Match, MatchStatus } from '../domain/match'
import type {
  ActivityQuestion,
  QuestionAnswer,
  QuestionReason,
} from '../domain/question'
import { dayOfActivity, toMatch } from '../adapters/matches-postgres'
import {
  activities,
  activityMatches,
  activityQuestions,
  perceivedEfforts,
  removedActivities,
} from '../adapters/tables'

const ACTIVITY = {
  id: activities.id,
  athleteId: activities.athleteId,
  sport: activities.sport,
  name: activities.name,
  startedAt: activities.startedAt,
  durationSeconds: activities.durationSeconds,
  distanceMeters: activities.distanceMeters,
  averageHeartRate: activities.averageHeartRate,
  averagePower: activities.averagePower,
  trainingLoad: activities.trainingLoad,
  elevationGainMeters: activities.elevationGainMeters,
  deviceName: activities.deviceName,
  race: activities.race,
}

export const activitiesOf = ({
  tx,
  athleteId,
}: AthleteScope): Promise<Activity[]> =>
  tx
    .select(ACTIVITY)
    .from(activities)
    .where(eq(activities.athleteId, athleteId))
    .orderBy(asc(activities.startedAt), asc(activities.id))

/** The Athlete's Activities that started from `from` up to, not including, `until`, oldest first. */
export const activitiesStartedBetween = (
  { tx, athleteId }: AthleteScope,
  from: Date,
  until: Date
): Promise<Activity[]> =>
  tx
    .select(ACTIVITY)
    .from(activities)
    .where(
      and(
        eq(activities.athleteId, athleteId),
        gte(activities.startedAt, from),
        lt(activities.startedAt, until)
      )
    )
    .orderBy(asc(activities.startedAt), asc(activities.id))

/**
 * The Activities whose own day, where the Athlete was, is from `from` up to,
 * not including, `until`, each with that day, as matching dates them.
 */
export const activitiesOnDaysBetween = (
  { tx, athleteId }: AthleteScope,
  from: string,
  until: string
): Promise<(Activity & { readonly on: string })[]> =>
  tx
    .select({ ...ACTIVITY, on: dayOfActivity })
    .from(activities)
    .where(
      and(
        eq(activities.athleteId, athleteId),
        // A day either side of the UTC days reaches every time zone, through the index on startedAt.
        gte(activities.startedAt, sql`(${from}::date - 1)::timestamptz`),
        sql`${activities.startedAt} < (${until}::date + 1)::timestamptz`,
        sql`${dayOfActivity} >= ${from}`,
        sql`${dayOfActivity} < ${until}`
      )
    )
    .orderBy(asc(activities.startedAt), asc(activities.id))

/** When each of the Athlete's Activities that started from `from` up to, not including, `until` started, and its Training Load, as Form needs them. */
export const trainingLoadsBetween = (
  { tx, athleteId }: AthleteScope,
  from: Date,
  until: Date
): Promise<{ startedAt: Date; trainingLoad: number }[]> =>
  tx
    .select({
      startedAt: activities.startedAt,
      trainingLoad: activities.trainingLoad,
    })
    .from(activities)
    .where(
      and(
        eq(activities.athleteId, athleteId),
        gte(activities.startedAt, from),
        lt(activities.startedAt, until)
      )
    )

/** Each of the Athlete's runs and rides that started from `from` up to, not including, `until`, with its Best Efforts and power curve and whether the Athlete hid them, oldest first. */
export const activityBestsBetween = (
  { tx, athleteId }: AthleteScope,
  from: Date,
  until: Date
): Promise<
  (Pick<Activity, 'id' | 'sport' | 'startedAt'> &
    ActivityBests & {
      readonly bestsHidden: boolean
      readonly hiddenEfforts: readonly number[]
    })[]
> =>
  tx
    .select({
      id: activities.id,
      sport: activities.sport,
      startedAt: activities.startedAt,
      bestEfforts: activities.bestEfforts,
      powerCurve: activities.powerCurve,
      bestsHidden: activities.bestsHidden,
      hiddenEfforts: activities.hiddenEfforts,
    })
    .from(activities)
    .where(
      and(
        eq(activities.athleteId, athleteId),
        inArray(activities.sport, ['running', 'cycling']),
        gte(activities.startedAt, from),
        lt(activities.startedAt, until)
      )
    )
    .orderBy(asc(activities.startedAt), asc(activities.id))

/** The Athlete's runs and rides that started from `from` up to, not including, `until`, with what measuring found and the Workout each carried out, oldest first. */
export const measuredActivitiesBetween = (
  { tx, athleteId }: AthleteScope,
  from: Date,
  until: Date
): Promise<
  (Pick<Activity, 'id' | 'sport' | 'startedAt'> &
    ActivityMeasures & {
      /** The Workout it was matched to and carried out, or null. */
      readonly workoutId: string | null
      /** How it compared with that Workout, step by step, or null. */
      readonly comparison: Comparison | null
    })[]
> =>
  tx
    .select({
      id: activities.id,
      sport: activities.sport,
      startedAt: activities.startedAt,
      best20MinutePower: activities.best20MinutePower,
      paceByHeartRate: activities.paceByHeartRate,
      workoutId: activityMatches.workoutId,
      comparison: activityMatches.comparison,
      heartRateDrift: activities.heartRateDrift,
    })
    .from(activities)
    .leftJoin(
      activityMatches,
      and(
        eq(activityMatches.activityId, activities.id),
        eq(activityMatches.athleteId, athleteId),
        // A replaced Workout was not carried out, whatever its comparison says.
        eq(activityMatches.status, 'matched')
      )
    )
    .where(
      and(
        eq(activities.athleteId, athleteId),
        inArray(activities.sport, ['running', 'cycling']),
        gte(activities.startedAt, from),
        lt(activities.startedAt, until)
      )
    )
    .orderBy(asc(activities.startedAt), asc(activities.id))

/** Where a reader stopped in an Athlete's Update: the place of the last change it was given. */
export type StoredPosition = number

/**
 * An Activity as an Update sends it, with its Provider, what was worked out
 * from it, what it matched, or null on a day no Season Plan covers, how
 * hard the Athlete said it felt, or null until they say, whether they hid
 * its Best Efforts from their bests, and the question
 * asked about it with their answer, or null when none waits or was answered.
 */
export type ChangedActivity = Activity &
  ActivityMeasures &
  ActivityBests & {
    readonly provider: string | null
    readonly match: Match | null
    readonly effort: number | null
    readonly bestsHidden: boolean
    readonly hiddenEfforts: readonly number[]
    readonly question: ActivityQuestion | null
    /** A strength session's Exercises and sets, or null when its Provider sent none. */
    readonly exercises: readonly ActivityExercise[] | null
  }

export interface ActivityChanges {
  /** Activities added or changed, in the order they were stored. */
  readonly changed: readonly ChangedActivity[]
  /** IDs of Activities removed. */
  readonly removed: readonly string[]
  /** The place of the last change on this page, or `after` when there were none. */
  readonly position: StoredPosition | null
  readonly hasMore: boolean
}

interface ChangeRow extends Record<string, unknown> {
  readonly id: string
  readonly removed: boolean
  readonly sport: Activity['sport'] | null
  readonly name: string | null
  readonly started_at: Date | string | null
  readonly duration_seconds: number | null
  readonly distance_meters: number | null
  readonly average_heart_rate: number | null
  readonly average_power: number | null
  readonly training_load: number | null
  readonly elevation_gain_meters: number | null
  readonly provider: string | null
  readonly device_name: string | null
  readonly best_20_minute_power: number | null
  readonly pace_by_heart_rate: readonly HeartRatePace[] | null
  readonly time_in_zones: TimeInZones | null
  readonly best_efforts: readonly BestEffort[] | null
  readonly power_curve: readonly PowerCurvePoint[] | null
  readonly bests_hidden: boolean | null
  readonly hidden_efforts: readonly number[] | null
  readonly exercises: readonly ActivityExercise[] | null
  readonly effort: number | null
  readonly stored_seq: string | number
  readonly status: MatchStatus | null
  readonly workout_id: string | null
  readonly workout_date: string | null
  readonly comparison: unknown
  readonly question_reasons: readonly QuestionReason[] | null
  readonly question_expires_on: string | null
  readonly question_answer: QuestionAnswer | null
}

const changedOf = (row: ChangeRow, athleteId: string): ChangedActivity => ({
  id: row.id,
  athleteId,
  sport: row.sport ?? 'running',
  name: row.name ?? '',
  startedAt: new Date(row.started_at ?? 0),
  durationSeconds: Number(row.duration_seconds),
  distanceMeters: row.distance_meters,
  averageHeartRate: row.average_heart_rate,
  averagePower: row.average_power,
  trainingLoad: Number(row.training_load),
  elevationGainMeters: row.elevation_gain_meters,
  provider: row.provider,
  deviceName: row.device_name,
  best20MinutePower: row.best_20_minute_power,
  paceByHeartRate: row.pace_by_heart_rate,
  timeInZones: row.time_in_zones,
  bestEfforts: row.best_efforts,
  powerCurve: row.power_curve,
  bestsHidden: row.bests_hidden ?? false,
  hiddenEfforts: row.hidden_efforts ?? [],
  exercises: row.exercises,
  effort: row.effort,
  match: toMatch({
    status: row.status,
    workoutId: row.workout_id,
    workoutDate: row.workout_date,
    comparison: row.comparison,
  }),
  question:
    row.question_reasons === null || row.question_expires_on === null
      ? null
      : {
          reasons: row.question_reasons,
          expiresOn: row.question_expires_on,
          answer: row.question_answer,
        },
})

// A withdrawn question reaches the phone as none.
const QUESTION_COLUMNS = sql`to_jsonb(q.reasons) as question_reasons, q.expires_on::text as question_expires_on, q.answer as question_answer`

const JOIN_QUESTION = sql`left join ${activityQuestions} q on q.athlete_id = a.athlete_id and q.activity_id = a.id and q.withdrawn_at is null`

/*
 * What changed for the Athlete after a place in their Update: Activities
 * added or changed, and Activities removed, in the one order every writer
 * numbers them in as it commits. One statement, so both come from the same
 * snapshot.
 */
export const activityChangesAfter = async (
  { tx, athleteId }: AthleteScope,
  after: StoredPosition | null,
  limit: number
): Promise<ActivityChanges> => {
  const from = after ?? 0
  const { rows } = await tx.execute<ChangeRow>(sql`
    select * from (
      select a.id, false as removed, a.sport, a.name, a.started_at, a.duration_seconds,
        a.distance_meters, a.average_heart_rate, a.average_power, a.training_load,
        a.elevation_gain_meters, a.provider, a.device_name, a.best_20_minute_power, a.pace_by_heart_rate,
        a.time_in_zones, a.best_efforts, a.power_curve, a.bests_hidden, a.hidden_efforts, a.exercises, e.effort, a.stored_seq, m.status, m.workout_id, m.workout_date::text, m.comparison,
        ${QUESTION_COLUMNS}
      from ${activities} a
      left join ${activityMatches} m on m.activity_id = a.id
      left join ${perceivedEfforts} e on e.athlete_id = a.athlete_id and e.activity_id = a.id
      ${JOIN_QUESTION}
      where a.athlete_id = ${athleteId} and a.stored_seq > ${from}
      union all
      select id, true, null, null, null, null, null, null, null, null,
        null, null, null, null, null, null, null, null, null, null, null, null, stored_seq, null, null, null, null,
        null, null, null
      from ${removedActivities}
      where athlete_id = ${athleteId} and stored_seq > ${from}
    ) as changes
    order by stored_seq
    limit ${limit + 1}
  `)
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    changed: page.flatMap((row) =>
      row.removed ? [] : [changedOf(row, athleteId)]
    ),
    removed: page.flatMap((row) => (row.removed ? [row.id] : [])),
    position: last === undefined ? after : Number(last.stored_seq),
    hasMore: rows.length > limit,
  }
}

/** The Athlete's Activities that started from `from` up to, not including, `until`, oldest first, each with what it matched, how hard it felt, the question asked about it, and the day it started on where the Athlete was, when the Provider said. */
export const activitiesWithMatchesBetween = async (
  { tx, athleteId }: AthleteScope,
  from: Date,
  until: Date
): Promise<(ChangedActivity & { readonly startedOn: string | null })[]> => {
  const { rows } = await tx.execute<
    ChangeRow & { started_on: string | null }
  >(sql`
    select a.id, false as removed, a.sport, a.name, a.started_at, a.started_on::text, a.duration_seconds,
      a.distance_meters, a.average_heart_rate, a.average_power, a.training_load,
      a.elevation_gain_meters, a.provider, a.device_name, a.best_20_minute_power, a.pace_by_heart_rate,
      a.time_in_zones, a.best_efforts, a.power_curve, a.bests_hidden, a.hidden_efforts, a.exercises, e.effort, a.stored_seq, m.status, m.workout_id, m.workout_date::text, m.comparison,
      ${QUESTION_COLUMNS}
    from ${activities} a
    left join ${activityMatches} m on m.activity_id = a.id
    left join ${perceivedEfforts} e on e.athlete_id = a.athlete_id and e.activity_id = a.id
    ${JOIN_QUESTION}
    where a.athlete_id = ${athleteId}
      and a.started_at >= ${from.toISOString()} and a.started_at < ${until.toISOString()}
    order by a.started_at, a.id
  `)
  return rows.map((row) => ({
    ...changedOf(row, athleteId),
    startedOn: row.started_on,
  }))
}

/** An Activity as the Export shows it, with what matching made of it. */
export interface ActivityOfRange {
  readonly id: string
  /** The Athlete's own day it started on. */
  readonly on: string
  readonly startedAt: Date
  readonly sport: string
  readonly name: string
  readonly durationSeconds: number
  readonly distanceMeters: number | null
  readonly elevationGainMeters: number | null
  readonly trainingLoad: number
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  readonly race: boolean | null
  /** Null before matching. */
  readonly match: {
    readonly status: MatchStatus
    readonly workoutId: string | null
  } | null
}

/**
 * The Activities whose own day, where the Athlete was, is from `from` to
 * `to`, both included, oldest first, each with what matching made of it, as
 * the Export shows them.
 */
export const activitiesOfRange = async (
  { tx, athleteId }: AthleteScope,
  from: string,
  to: string
): Promise<ActivityOfRange[]> => {
  const rows = await tx
    .select({
      id: activities.id,
      on: dayOfActivity,
      startedAt: activities.startedAt,
      sport: activities.sport,
      name: activities.name,
      durationSeconds: activities.durationSeconds,
      distanceMeters: activities.distanceMeters,
      elevationGainMeters: activities.elevationGainMeters,
      trainingLoad: activities.trainingLoad,
      averageHeartRate: activities.averageHeartRate,
      averagePower: activities.averagePower,
      race: activities.race,
      status: activityMatches.status,
      workoutId: activityMatches.workoutId,
    })
    .from(activities)
    .leftJoin(
      activityMatches,
      and(
        eq(activityMatches.athleteId, athleteId),
        eq(activityMatches.activityId, activities.id)
      )
    )
    .where(
      and(
        eq(activities.athleteId, athleteId),
        // A day either side of the UTC days reaches every time zone, through the index on startedAt.
        gte(activities.startedAt, sql`(${from}::date - 1)::timestamptz`),
        sql`${activities.startedAt} < (${to}::date + 2)::timestamptz`,
        sql`${dayOfActivity} between ${from} and ${to}`
      )
    )
    .orderBy(asc(activities.startedAt), asc(activities.id))
  return rows.map(({ status, workoutId, ...activity }) => ({
    ...activity,
    match: status === null ? null : { status, workoutId },
  }))
}
