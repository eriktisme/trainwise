import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Activity } from '../domain/activity'
import { activities } from '../adapters/tables'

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

/** Where a reader stopped in the order Activities were stored: the last one it was given. */
export interface StoredPosition {
  /** When TrainWise stored it, to the microsecond, as Postgres prints it in UTC. */
  readonly storedAt: string
  readonly id: string
}

export interface ActivitiesStored {
  readonly activities: readonly Activity[]
  /** The last Activity in `activities`, or `after` when there were none. */
  readonly position: StoredPosition | null
  readonly hasMore: boolean
}

/*
 * Activities are only ever added, never changed or removed, so what changed
 * since a position is what was stored after it.
 */
export const activitiesStoredAfter = async (
  { tx, athleteId }: AthleteScope,
  after: StoredPosition | null,
  limit: number
): Promise<ActivitiesStored> => {
  const rows = await tx
    .select({
      ...ACTIVITY,
      // Text keeps the microseconds a JavaScript Date would drop, so a position never repeats a row.
      storedAt: sql<string>`to_char(${activities.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(activities)
    .where(
      and(
        eq(activities.athleteId, athleteId),
        after === null
          ? undefined
          : sql`(${activities.createdAt}, ${activities.id}) > (${after.storedAt}::timestamptz, ${after.id}::uuid)`
      )
    )
    .orderBy(asc(activities.createdAt), asc(activities.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    activities: page.map((row): Activity => ({
      id: row.id,
      athleteId: row.athleteId,
      sport: row.sport,
      name: row.name,
      startedAt: row.startedAt,
      durationSeconds: row.durationSeconds,
      distanceMeters: row.distanceMeters,
      averageHeartRate: row.averageHeartRate,
      averagePower: row.averagePower,
      trainingLoad: row.trainingLoad,
    })),
    position:
      last === undefined ? after : { storedAt: last.storedAt, id: last.id },
    hasMore: rows.length > limit,
  }
}
