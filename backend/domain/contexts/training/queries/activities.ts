import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Activity } from '../domain/activity'
import type { Match, MatchStatus } from '../domain/match'
import { toMatch } from '../adapters/matches-postgres'
import {
  activities,
  activityMatches,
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

/** Where a reader stopped in an Athlete's Update: the place of the last change it was given. */
export type StoredPosition = number

/** An Activity as an Update sends it, with what it matched, or null on a day no Season Plan covers. */
export type ChangedActivity = Activity & { readonly match: Match | null }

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
  readonly stored_seq: string | number
  readonly status: MatchStatus | null
  readonly workout_id: string | null
  readonly workout_date: string | null
  readonly comparison: unknown
}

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
        a.distance_meters, a.average_heart_rate, a.average_power, a.training_load, a.stored_seq,
        m.status, m.workout_id, m.workout_date::text, m.comparison
      from ${activities} a
      left join ${activityMatches} m on m.activity_id = a.id
      where a.athlete_id = ${athleteId} and a.stored_seq > ${from}
      union all
      select id, true, null, null, null, null, null, null, null, null, stored_seq,
        null, null, null, null
      from ${removedActivities}
      where athlete_id = ${athleteId} and stored_seq > ${from}
    ) as changes
    order by stored_seq
    limit ${limit + 1}
  `)
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    changed: page.flatMap((row): ChangedActivity[] =>
      row.removed
        ? []
        : [
            {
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
              match: toMatch({
                status: row.status,
                workoutId: row.workout_id,
                workoutDate: row.workout_date,
                comparison: row.comparison,
              }),
            },
          ]
    ),
    removed: page.flatMap((row) => (row.removed ? [row.id] : [])),
    position: last === undefined ? after : Number(last.stored_seq),
    hasMore: rows.length > limit,
  }
}
