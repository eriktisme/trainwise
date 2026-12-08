import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Activity } from '../domain/activity'
import { activities, removedActivities } from '../adapters/tables'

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

export interface ActivityChanges {
  /** Activities added or changed, in the order they were stored. */
  readonly changed: readonly Activity[]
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
      select id, false as removed, sport, name, started_at, duration_seconds,
        distance_meters, average_heart_rate, average_power, training_load, stored_seq
      from ${activities}
      where athlete_id = ${athleteId} and stored_seq > ${from}
      union all
      select id, true, null, null, null, null, null, null, null, null, stored_seq
      from ${removedActivities}
      where athlete_id = ${athleteId} and stored_seq > ${from}
    ) as changes
    order by stored_seq
    limit ${limit + 1}
  `)
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    changed: page.flatMap((row): Activity[] =>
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
            },
          ]
    ),
    removed: page.flatMap((row) => (row.removed ? [row.id] : [])),
    position: last === undefined ? after : Number(last.stored_seq),
    hasMore: rows.length > limit,
  }
}
