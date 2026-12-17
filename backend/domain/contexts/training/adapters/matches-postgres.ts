import {
  and,
  eq,
  gte,
  inArray,
  lte,
  notInArray,
  type SQL,
  sql,
} from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'
import { canonical } from '@/domain/platform/canonical'
import { recordMessage } from '@/domain/outbox'

import type { AthletesMatches, StoredActivityToMatch } from '../app/ports'
import type { Match, MatchStatus } from '../domain/match'
import { numberChanges } from './postgres'
import {
  activities,
  activityMatches,
  missedWorkouts,
  perceivedEfforts,
} from './tables'

// Keeps matching's advisory locks apart from any other use of them, such as planning's 26.
const LOCK_SPACE = 27

// The Athlete's own day where the Provider said, and the day in UTC where it did not.
export const dayOfActivity = sql<string>`coalesce(${activities.startedOn}, (${activities.startedAt} at time zone 'UTC')::date)::text`

const MATCH_COLUMNS = {
  status: activityMatches.status,
  workoutId: activityMatches.workoutId,
  workoutDate: activityMatches.workoutDate,
  comparison: activityMatches.comparison,
}

export interface MatchRow {
  readonly status: MatchStatus | null
  readonly workoutId: string | null
  readonly workoutDate: string | null
  readonly comparison: unknown
}

export const toMatch = (row: MatchRow): Match | null => {
  if (row.status === null) return null
  if (row.status === 'matched' || row.status === 'replaced')
    return {
      status: row.status,
      workoutId: row.workoutId ?? '',
      workoutDate: row.workoutDate ?? '',
      comparison: row.comparison as Extract<
        Match,
        { workoutId: string }
      >['comparison'],
    }
  return { status: row.status }
}

const fromMatch = (match: Match) =>
  match.status === 'matched' || match.status === 'replaced'
    ? {
        status: match.status,
        workoutId: match.workoutId,
        workoutDate: match.workoutDate,
        comparison: match.comparison,
      }
    : {
        status: match.status,
        workoutId: null,
        workoutDate: null,
        comparison: null,
      }

const MISSED = {
  workoutId: missedWorkouts.workoutId,
  date: missedWorkouts.date,
}

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesMatches = (
  scope: AthleteScope
): AthletesMatches => {
  const { tx, athleteId } = scope
  // One message for each Workout marked or unmarked, so planning answers its Week.
  const announce = async (
    type: 'workout missed' | 'workout no longer missed',
    workouts: readonly { workoutId: string; date: string }[]
  ) => {
    for (const { workoutId, date } of workouts)
      await recordMessage(scope, { type, payload: { workoutId, date } })
  }
  const select = () =>
    tx
      .select({
        id: activities.id,
        sport: activities.sport,
        day: dayOfActivity,
        seconds: activities.durationSeconds,
        distanceMeters: activities.distanceMeters,
        averageHeartRate: activities.averageHeartRate,
        averagePower: activities.averagePower,
        trainingLoad: activities.trainingLoad,
        intervals: activities.intervals,
        ...MATCH_COLUMNS,
        effort: perceivedEfforts.effort,
      })
      .from(activities)
      .leftJoin(activityMatches, eq(activityMatches.activityId, activities.id))
      .leftJoin(
        perceivedEfforts,
        and(
          eq(perceivedEfforts.athleteId, activities.athleteId),
          eq(perceivedEfforts.activityId, activities.id)
        )
      )
  type Row = Awaited<ReturnType<ReturnType<typeof select>['where']>>[number]
  const toStored = (row: Row): StoredActivityToMatch => ({
    id: row.id,
    sport: row.sport,
    day: row.day,
    seconds: row.seconds,
    distanceMeters: row.distanceMeters,
    averageHeartRate: row.averageHeartRate,
    averagePower: row.averagePower,
    trainingLoad: row.trainingLoad,
    intervals: row.intervals ?? null,
    match: toMatch(row),
    effort: row.effort,
  })
  const changedOf = async (
    matches: ReadonlyMap<string, Match>
  ): Promise<[string, Match][]> => {
    const stored = await tx
      .select({ activityId: activityMatches.activityId, ...MATCH_COLUMNS })
      .from(activityMatches)
      .where(
        and(
          eq(activityMatches.athleteId, athleteId),
          inArray(activityMatches.activityId, [...matches.keys()])
        )
      )
    const before = new Map(
      stored.map((row) => [row.activityId, canonical(toMatch(row))])
    )
    return [...matches].filter(
      ([id, match]) => before.get(id) !== canonical(match)
    )
  }
  // Answers the Activities it wrote, which a `setWhere` may leave some out of.
  const upsert = async (
    changed: readonly [string, Match][],
    { setWhere }: { readonly setWhere?: SQL }
  ): Promise<string[]> => {
    const written = await tx
      .insert(activityMatches)
      .values(
        changed.map(([activityId, match]) => ({
          activityId,
          athleteId,
          ...fromMatch(match),
        }))
      )
      .onConflictDoUpdate({
        target: activityMatches.activityId,
        set: {
          status: sql`excluded.status`,
          workoutId: sql`excluded.workout_id`,
          workoutDate: sql`excluded.workout_date`,
          comparison: sql`excluded.comparison`,
          matchedAt: sql`now()`,
        },
        ...(setWhere === undefined ? {} : { setWhere }),
      })
      .returning({ activityId: activityMatches.activityId })
    return written.map((row) => row.activityId)
  }
  // Numbered again, so the phone's next Update brings each Activity with its Match.
  const sendAgain = async (ids: readonly string[]): Promise<void> => {
    if (ids.length === 0) return
    await tx
      .update(activities)
      .set({ storedSeq: null })
      .where(
        and(
          eq(activities.athleteId, athleteId),
          inArray(activities.id, [...ids])
        )
      )
    await numberChanges(tx, athleteId)
  }
  return {
    activitiesOn: async (from, until) => {
      const rows = await select().where(
        and(
          eq(activities.athleteId, athleteId),
          // A day where the Athlete was starts at most 14 hours before, and ends 12 after, the same day in UTC.
          gte(activities.startedAt, sql`(${from}::date - 1)::timestamptz`),
          sql`${activities.startedAt} < (${until}::date + 2)::timestamptz`,
          sql`${dayOfActivity} between ${from} and ${until}`
        )
      )
      return rows.map(toStored)
    },
    activity: async (id) => {
      const [row] = await select().where(
        and(eq(activities.athleteId, athleteId), eq(activities.id, id))
      )
      return row === undefined ? null : toStored(row)
    },
    answeredWorkouts: async (from, until) => {
      const rows = await tx
        .select({ workoutId: activityMatches.workoutId })
        .from(activityMatches)
        .where(
          and(
            eq(activityMatches.athleteId, athleteId),
            eq(activityMatches.status, 'replaced'),
            gte(activityMatches.workoutDate, from),
            lte(activityMatches.workoutDate, until)
          )
        )
      return new Set(rows.flatMap((row) => row.workoutId ?? []))
    },
    doneAs: async (workoutId) => {
      const [row] = await tx
        .select({ activityId: activityMatches.activityId })
        .from(activityMatches)
        .where(
          and(
            eq(activityMatches.athleteId, athleteId),
            eq(activityMatches.workoutId, workoutId)
          )
        )
        .limit(1)
      return row?.activityId ?? null
    },
    lock: async () => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(${LOCK_SPACE}, hashtext(${athleteId}))`
      )
    },
    save: async (matches) => {
      if (matches.size === 0) return 0
      const changed = await changedOf(matches)
      if (changed.length === 0) return 0
      const written = await upsert(changed, {
        // An answer stored since this run read it stays, whatever the run made of the day.
        setWhere: sql`${activityMatches.status} not in ('replaced', 'extra', 'not-training')`,
      })
      await sendAgain(written)
      return written.length
    },
    answer: async (activityId, match) => {
      const changed = await changedOf(new Map([[activityId, match]]))
      if (changed.length === 0) return
      await sendAgain(await upsert(changed, {}))
    },
    rematch: async (from, until) => {
      await recordMessage(scope, {
        type: 'match activities',
        payload: { from, until },
      })
    },
    markMissed: async (from, until, missed) => {
      const inRange = and(
        eq(missedWorkouts.athleteId, athleteId),
        gte(missedWorkouts.date, from),
        lte(missedWorkouts.date, until)
      )
      const unmarked = await tx
        .delete(missedWorkouts)
        .where(
          missed.length === 0
            ? inRange
            : and(
                inRange,
                notInArray(
                  missedWorkouts.workoutId,
                  missed.map((workout) => workout.workoutId)
                )
              )
        )
        .returning(MISSED)
      await announce('workout no longer missed', unmarked)
      if (missed.length === 0) return
      const marked = await tx
        .insert(missedWorkouts)
        .values(missed.map((workout) => ({ ...workout, athleteId })))
        .onConflictDoNothing({ target: missedWorkouts.workoutId })
        .returning(MISSED)
      await announce('workout missed', marked)
    },
    unmarkMissed: async (workoutId) => {
      const unmarked = await tx
        .delete(missedWorkouts)
        .where(
          and(
            eq(missedWorkouts.athleteId, athleteId),
            eq(missedWorkouts.workoutId, workoutId)
          )
        )
        .returning(MISSED)
      await announce('workout no longer missed', unmarked)
    },
  }
}
