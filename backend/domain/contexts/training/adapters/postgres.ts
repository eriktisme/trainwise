import { and, eq, gt, inArray, sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'

import type { AthleteScope, Transaction } from '@/domain/db/connection'

import type { AthletesActivities } from '../app/ports'
import { activities, removedActivities, updateCounters } from './tables'

/*
 * Gives every row of the Athlete not yet numbered its place in the Update.
 * The counter's row lock is held until this transaction ends, so a second
 * writer numbers only after this one commits, and numbers follow commits.
 */
export const numberChanges = async (
  tx: Transaction,
  athleteId: string
): Promise<void> => {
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
  tx: Transaction,
  athleteId: string,
  where: ReturnType<typeof and>
): Promise<number> => {
  const removed = await tx
    .delete(activities)
    .where(and(eq(activities.athleteId, athleteId), where))
    .returning({
      id: activities.id,
      provider: activities.provider,
      providerActivityId: activities.providerActivityId,
    })
  if (removed.length === 0) return 0
  await tx
    .insert(removedActivities)
    .values(removed.map((row) => ({ ...row, athleteId })))
    .onConflictDoNothing({ target: removedActivities.id })
  await numberChanges(tx, athleteId)
  return removed.length
}

export const postgresAthletesActivities = ({
  tx,
  athleteId,
}: AthleteScope): AthletesActivities => ({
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
  recordFrom: async (provider, given, { notRemovedAfter } = {}) => {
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
    const stored = await tx
      .insert(activities)
      .values(
        toRecord.map((activity) => ({
          ...activity,
          // Made once, here; an Activity already stored keeps the ID the phone has.
          id: uuidv7(),
          athleteId,
          provider,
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
          // Numbered again, so the phone is sent the change.
          storedSeq: null,
        },
        // An unchanged Activity keeps its place, so fetching it again sends the phone nothing.
        setWhere: sql`(${activities.sport}, ${activities.name}, ${activities.startedAt}, ${activities.durationSeconds}, ${activities.distanceMeters}, ${activities.averageHeartRate}, ${activities.averagePower}, ${activities.trainingLoad})
          is distinct from (excluded.sport, excluded.name, excluded.started_at, excluded.duration_seconds, excluded.distance_meters, excluded.average_heart_rate, excluded.average_power, excluded.training_load)`,
      })
      .returning({ id: activities.id })
    if (stored.length > 0) await numberChanges(tx, athleteId)
    return stored.length
  },
  removeFrom: async (provider, providerActivityIds) => {
    if (providerActivityIds.length === 0) return 0
    return removeWhere(
      tx,
      athleteId,
      and(
        eq(activities.provider, provider),
        inArray(activities.providerActivityId, [...providerActivityIds])
      )
    )
  },
  removeEveryOneFrom: (provider) =>
    removeWhere(tx, athleteId, eq(activities.provider, provider)),
  position: async () => {
    const [counter] = await tx
      .select({ last: updateCounters.last })
      .from(updateCounters)
      .where(eq(updateCounters.athleteId, athleteId))
    return counter?.last ?? 0
  },
  numberWaiting: () => numberChanges(tx, athleteId),
})
