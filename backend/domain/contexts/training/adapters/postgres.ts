import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'

import type { AthleteScope, Transaction } from '@/domain/db/connection'
import { messageIdFor, recordMessage } from '@/domain/outbox'

import type { AthletesActivities } from '../app/ports'
import {
  activities,
  activityMatches,
  removedActivities,
  updateCounters,
} from './tables'

/*
 * Gives every row of the Athlete not yet numbered its place in the Update.
 * The counter's row lock is held until this transaction ends, so a second
 * writer numbers only after this one commits, and numbers follow commits.
 */
export const numberChanges = async (
  tx: Transaction,
  athleteId: string
): Promise<number> => {
  const base = await lockUpdates(tx, athleteId)
  const numberedActivities = await tx.execute<{ seq: string }>(sql`
    with numbered as (
      select id, ${base}::bigint + row_number() over (order by started_at, id) as seq
      from ${activities}
      where athlete_id = ${athleteId} and stored_seq is null
    )
    update ${activities} as a set stored_seq = numbered.seq
    from numbered where a.id = numbered.id
    returning numbered.seq
  `)
  const afterActivities = base + numberedActivities.rows.length
  const numberedRemovals = await tx.execute<{ seq: string }>(sql`
    with numbered as (
      select id, ${afterActivities}::bigint + row_number() over (order by id) as seq
      from ${removedActivities}
      where athlete_id = ${athleteId} and stored_seq is null
    )
    update ${removedActivities} as r set stored_seq = numbered.seq
    from numbered where r.id = numbered.id
    returning numbered.seq
  `)
  const last = afterActivities + numberedRemovals.rows.length
  if (last !== base)
    await tx
      .update(updateCounters)
      .set({ last })
      .where(eq(updateCounters.athleteId, athleteId))
  return last
}

const jsonOf = (value: unknown) =>
  value === null ? null : JSON.stringify(value)

const DAY = sql<string>`coalesce(started_on, (started_at at time zone 'UTC')::date)::text`

/*
 * Asks the jobs Worker to match the days Activities were stored or removed
 * on, once this transaction commits. Its ID is the place in the Update this
 * write took, so a write repeated with nothing new asks for nothing.
 */
const askForMatching = async (
  scope: AthleteScope,
  days: readonly string[],
  position: number
): Promise<void> => {
  const sorted = days.toSorted()
  const from = sorted[0]
  const until = sorted.at(-1)
  if (from === undefined || until === undefined) return
  await recordMessage(scope, {
    type: 'match activities',
    // `stored`, so matching knows Activities changed on these days, which may move a Season Plan's history.
    payload: { from, until, stored: true },
    id: messageIdFor(`match-activities:${scope.athleteId}:${position}`),
  })
}

// Takes the Athlete's counter row lock until the transaction ends, and answers the last place handed out.
const lockUpdates = async (
  tx: Transaction,
  athleteId: string
): Promise<number> => {
  const [counter] = await tx
    .insert(updateCounters)
    .values({ athleteId })
    .onConflictDoUpdate({
      target: updateCounters.athleteId,
      set: { last: sql`${updateCounters.last}` },
    })
    .returning({ last: updateCounters.last })
  return counter?.last ?? 0
}

// The removed rows go to the tombstones with their Provider's IDs, and are numbered with everything else.
const removeWhere = async (
  scope: AthleteScope,
  where: ReturnType<typeof and>
): Promise<number> => {
  const { tx, athleteId } = scope
  const removed = await tx
    .delete(activities)
    .where(and(eq(activities.athleteId, athleteId), where))
    .returning({
      id: activities.id,
      provider: activities.provider,
      providerActivityId: activities.providerActivityId,
      day: DAY,
    })
  if (removed.length === 0) return 0
  await tx.delete(activityMatches).where(
    and(
      eq(activityMatches.athleteId, athleteId),
      inArray(
        activityMatches.activityId,
        removed.map((row) => row.id)
      )
    )
  )
  await tx
    .insert(removedActivities)
    .values(removed.map(({ day: _day, ...row }) => ({ ...row, athleteId })))
    .onConflictDoNothing({ target: removedActivities.id })
  const position = await numberChanges(tx, athleteId)
  // The Workout a removed Activity was matched to may now be missed.
  await askForMatching(
    scope,
    removed.map((row) => row.day),
    position
  )
  return removed.length
}

export const postgresAthletesActivities = (
  scope: AthleteScope
): AthletesActivities => {
  const { tx, athleteId } = scope
  return {
    record: async (toRecord) => {
      if (toRecord.length === 0) return 0
      const added = await tx
        .insert(activities)
        .values(toRecord.map((activity) => ({ ...activity, athleteId })))
        .onConflictDoNothing({ target: activities.id })
        .returning({ id: activities.id })
      if (added.length > 0) await numberChanges(tx, athleteId)
      return added.length
    },
    recordFrom: async (source, given, { notRemovedAfter } = {}) => {
      const { provider, account } = source
      let toRecord = given
      if (notRemovedAfter !== undefined && given.length > 0) {
        // Locked first, so no removal commits between this check and the insert.
        await lockUpdates(tx, athleteId)
        const removedSince = await tx
          .select({ providerActivityId: removedActivities.providerActivityId })
          .from(removedActivities)
          .where(
            and(
              eq(removedActivities.athleteId, athleteId),
              eq(removedActivities.provider, provider),
              inArray(
                removedActivities.providerActivityId,
                given.map((activity) => activity.providerActivityId)
              ),
              gt(removedActivities.storedSeq, notRemovedAfter)
            )
          )
        const gone = new Set(removedSince.map((row) => row.providerActivityId))
        toRecord = given.filter(
          (activity) => !gone.has(activity.providerActivityId)
        )
      }
      if (toRecord.length === 0) return 0
      const otherChanges = sql`((${activities.sport}, ${activities.name}, ${activities.startedAt}, ${activities.durationSeconds}, ${activities.distanceMeters}, ${activities.averageHeartRate}, ${activities.averagePower}, ${activities.trainingLoad})
          is distinct from (excluded.sport, excluded.name, excluded.started_at, excluded.duration_seconds, excluded.distance_meters, excluded.average_heart_rate, excluded.average_power, excluded.training_load)
          or (excluded.elevation_gain_meters is not null and excluded.elevation_gain_meters is distinct from ${activities.elevationGainMeters})
          or (excluded.device_name is not null and excluded.device_name is distinct from ${activities.deviceName})
          or (excluded.race is not null and excluded.race is distinct from ${activities.race})
          or (excluded.started_on is not null and excluded.started_on is distinct from ${activities.startedOn})
          or (excluded.intervals is not null and excluded.intervals is distinct from ${activities.intervals}))`
      const zonesChanged = sql`(excluded.time_in_zones is not null and excluded.time_in_zones is distinct from ${activities.timeInZones})`
      // Exercises arriving changes nothing measured, but the phone is sent them, as for a workout stored before they were kept.
      const exercisesChanged = sql`(excluded.exercises is not null and excluded.exercises is distinct from ${activities.exercises})`
      const stored = await tx
        .insert(activities)
        .values(
          toRecord.map((activity) => ({
            ...activity,
            // Made once, here; an Activity already stored keeps the ID the phone has.
            id: uuidv7(),
            athleteId,
            provider,
            providerAccount: account,
          }))
        )
        .onConflictDoUpdate({
          target: [
            activities.athleteId,
            activities.provider,
            activities.providerActivityId,
          ],
          set: {
            sport: sql`excluded.sport`,
            name: sql`excluded.name`,
            startedAt: sql`excluded.started_at`,
            durationSeconds: sql`excluded.duration_seconds`,
            distanceMeters: sql`excluded.distance_meters`,
            averageHeartRate: sql`excluded.average_heart_rate`,
            averagePower: sql`excluded.average_power`,
            trainingLoad: sql`excluded.training_load`,
            // A list from an older Worker carries neither, so neither clears what a newer one brought.
            elevationGainMeters: sql`coalesce(excluded.elevation_gain_meters, ${activities.elevationGainMeters})`,
            deviceName: sql`coalesce(excluded.device_name, ${activities.deviceName})`,
            race: sql`coalesce(excluded.race, ${activities.race})`,
            timeInZones: sql`coalesce(excluded.time_in_zones, ${activities.timeInZones})`,
            // Changed at the Provider, such as cropped, so what was worked out from it is worked out again; time in zones arriving for the first time changes nothing measured.
            measuredAt: sql`case when ${otherChanges} or ${activities.timeInZones} is not null then null else ${activities.measuredAt} end`,
            startedOn: sql`coalesce(excluded.started_on, ${activities.startedOn})`,
            // A list of Activities carries no intervals, so it never clears those a single fetch brought.
            intervals: sql`coalesce(excluded.intervals, ${activities.intervals})`,
            exercises: sql`coalesce(excluded.exercises, ${activities.exercises})`,
            // Numbered again, so the phone is sent the change.
            storedSeq: null,
          },
          // An unchanged Activity keeps its place, so fetching it again sends the phone nothing.
          setWhere: sql`${otherChanges} or ${zonesChanged} or ${exercisesChanged}`,
        })
        .returning({ id: activities.id, day: DAY })
      if (stored.length === 0) return 0
      const position = await numberChanges(tx, athleteId)
      await askForMatching(
        scope,
        stored.map((row) => row.day),
        position
      )
      return stored.length
    },
    removeFrom: async (provider, providerActivityIds) => {
      if (providerActivityIds.length === 0) return 0
      return removeWhere(
        scope,
        and(
          eq(activities.provider, provider),
          inArray(activities.providerActivityId, [...providerActivityIds])
        )
      )
    },
    removeOtherAccounts: ({ provider, account }) =>
      removeWhere(
        scope,
        and(
          eq(activities.provider, provider),
          ne(activities.providerAccount, account)
        )
      ),
    claimUnknown: async ({ provider, account }) => {
      await tx
        .update(activities)
        .set({ providerAccount: account })
        .where(
          and(
            eq(activities.athleteId, athleteId),
            eq(activities.provider, provider),
            isNull(activities.providerAccount)
          )
        )
    },
    position: async () => {
      const [counter] = await tx
        .select({ last: updateCounters.last })
        .from(updateCounters)
        .where(eq(updateCounters.athleteId, athleteId))
      return counter?.last ?? 0
    },
    numberWaiting: async () => {
      await numberChanges(tx, athleteId)
    },
    toMeasure: async (provider, limit) => {
      const rows = await tx
        .select({
          providerActivityId: activities.providerActivityId,
          sport: activities.sport,
          startedAt: activities.startedAt,
          durationSeconds: activities.durationSeconds,
          day: DAY,
          averageHeartRate: activities.averageHeartRate,
          averagePower: activities.averagePower,
          onlyZones: sql<boolean>`${activities.measuredAt} is not null`,
          hasBestEfforts: sql<boolean>`${activities.bestEfforts} is not null`,
          paceTries: activities.paceTries,
        })
        .from(activities)
        .where(
          and(
            eq(activities.athleteId, athleteId),
            eq(activities.provider, provider),
            or(isNull(activities.measuredAt), isNull(activities.timeInZones)),
            isNotNull(activities.providerActivityId)
          )
        )
        .orderBy(desc(activities.startedAt), desc(activities.id))
        .limit(limit)
      return rows.flatMap(({ providerActivityId, ...row }) =>
        providerActivityId === null ? [] : [{ ...row, providerActivityId }]
      )
    },
    recordMeasures: async (provider, measured) => {
      let changed = 0
      for (const each of measured) {
        const shown = {
          ...(each.best20MinutePower === undefined
            ? {}
            : { best20MinutePower: each.best20MinutePower }),
          ...(each.paceByHeartRate === undefined
            ? {}
            : { paceByHeartRate: each.paceByHeartRate }),
          ...(each.heartRateDrift === undefined
            ? {}
            : { heartRateDrift: each.heartRateDrift }),
          ...(each.timeInZones === undefined
            ? {}
            : { timeInZones: each.timeInZones }),
          ...(each.powerCurve === undefined
            ? {}
            : { powerCurve: each.powerCurve }),
          ...(each.bestEfforts === undefined
            ? {}
            : { bestEfforts: each.bestEfforts }),
          ...(each.elevationGainMeters === undefined
            ? {}
            : { elevationGainMeters: each.elevationGainMeters }),
          ...(each.deviceName === undefined
            ? {}
            : { deviceName: each.deviceName }),
        }
        const [row] = await tx
          .update(activities)
          .set({
            ...shown,
            ...(each.paceFailed
              ? {
                  measuredAt: null,
                  paceTries: sql`${activities.paceTries} + 1`,
                }
              : { measuredAt: sql`now()` }),
            // Numbered again only when the phone would show something new, or a Forecast would read it, as heart-rate drift.
            storedSeq: sql`case when (${activities.best20MinutePower}, ${activities.paceByHeartRate}, ${activities.timeInZones}, ${activities.bestEfforts}, ${activities.powerCurve}, ${activities.elevationGainMeters}, ${activities.deviceName}, ${activities.heartRateDrift})
              is distinct from (${each.best20MinutePower === undefined ? activities.best20MinutePower : each.best20MinutePower}::integer,
                ${each.paceByHeartRate === undefined ? activities.paceByHeartRate : jsonOf(each.paceByHeartRate)}::jsonb,
                ${each.timeInZones === undefined ? activities.timeInZones : jsonOf(each.timeInZones)}::jsonb,
                ${each.bestEfforts === undefined ? activities.bestEfforts : jsonOf(each.bestEfforts)}::jsonb,
                ${each.powerCurve === undefined ? activities.powerCurve : jsonOf(each.powerCurve)}::jsonb,
                ${each.elevationGainMeters === undefined ? activities.elevationGainMeters : each.elevationGainMeters}::integer,
                ${each.deviceName === undefined ? activities.deviceName : each.deviceName}::text,
                ${each.heartRateDrift === undefined ? activities.heartRateDrift : each.heartRateDrift}::real)
              then null else ${activities.storedSeq} end`,
          })
          .where(
            and(
              eq(activities.athleteId, athleteId),
              eq(activities.provider, provider),
              eq(activities.providerActivityId, each.providerActivityId)
            )
          )
          .returning({ storedSeq: activities.storedSeq })
        if (row !== undefined && row.storedSeq === null) changed += 1
      }
      if (changed > 0) {
        await numberChanges(tx, athleteId)
        // A Forecast reads the measures, so it waits for them rather than the night.
        await recordMessage(scope, { type: 'update forecasts', payload: {} })
      }
      return changed
    },
  }
}
