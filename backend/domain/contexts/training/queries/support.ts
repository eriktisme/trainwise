import { and, desc, eq, isNotNull, max } from 'drizzle-orm'

import type { ConsoleScope } from '@/domain/db/connection'

import { dayOfActivity } from '../adapters/matches-postgres'
import { activities, activityMatches } from '../adapters/tables'
import type { Sport } from '../domain/activity'
import type { MatchStatus } from '../domain/match'

/*
 * What the support console asks, reading only the columns its role is
 * granted: never an Activity's name, what the body did, or how it compared.
 */

export interface RecentActivity {
  readonly id: string
  /** The Athlete's own day it started on. */
  readonly date: string
  readonly sport: Sport
  readonly durationSeconds: number
  /** Null when matching wrote nothing for it, as on a day no Season Plan covers. */
  readonly status: MatchStatus | null
  readonly workoutDate: string | null
}

/** The Athlete's newest Activities, at most `limit`, newest first, each with what it matched. */
export const recentActivitiesOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<RecentActivity[]> =>
  tx
    .select({
      id: activities.id,
      date: dayOfActivity,
      sport: activities.sport,
      durationSeconds: activities.durationSeconds,
      status: activityMatches.status,
      workoutDate: activityMatches.workoutDate,
    })
    .from(activities)
    .leftJoin(
      activityMatches,
      and(
        eq(activityMatches.activityId, activities.id),
        eq(activityMatches.athleteId, athleteId)
      )
    )
    .where(eq(activities.athleteId, athleteId))
    .orderBy(desc(activities.startedAt), desc(activities.id))
    .limit(limit)

/** An Activity by when TrainWise first stored it, which one changed at its Provider later keeps. */
export interface StoredActivity extends Pick<
  RecentActivity,
  'date' | 'sport' | 'status'
> {
  readonly storedAt: Date
}

/** The Activities TrainWise stored last, at most `limit`, newest stored first. */
export const storedActivitiesOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<StoredActivity[]> =>
  tx
    .select({
      storedAt: activities.createdAt,
      date: dayOfActivity,
      sport: activities.sport,
      status: activityMatches.status,
    })
    .from(activities)
    .leftJoin(
      activityMatches,
      and(
        eq(activityMatches.activityId, activities.id),
        eq(activityMatches.athleteId, athleteId)
      )
    )
    .where(eq(activities.athleteId, athleteId))
    // An Import stores a page at once, so those of one instant stand by their own day.
    .orderBy(
      desc(activities.createdAt),
      desc(activities.startedAt),
      desc(activities.id)
    )
    .limit(limit)

/** When TrainWise first stored the newest Activity it has from each Provider; one changed there later keeps its time. */
export const newestActivityStoredOf = async ({
  tx,
  athleteId,
}: ConsoleScope): Promise<ReadonlyMap<string, Date>> => {
  const rows = await tx
    .select({
      provider: activities.provider,
      at: max(activities.createdAt),
    })
    .from(activities)
    .where(
      and(eq(activities.athleteId, athleteId), isNotNull(activities.provider))
    )
    .groupBy(activities.provider)
  return new Map(
    rows.flatMap(({ provider, at }) =>
      provider === null || at === null ? [] : [[provider, at] as const]
    )
  )
}
