import { and, desc, eq, notInArray, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import {
  canCarry,
  thresholdChangesOf,
  type Thresholds,
  ThresholdsRefused,
} from '../domain/thresholds'
import { athleteProfiles, sportThresholds, thresholdHistory } from './tables'

// Its own space, beside planning's 26 and training's 27, so it waits on no other lock of the Athlete.
const LOCK_SPACE = 28

/*
 * Replaces the Athlete's Thresholds and Zones with what the Provider holds,
 * a Sport it no longer has included, and adds each value that moved to
 * their Threshold history. Only trainwise_mirror may write them,
 * so it takes that role for the rest of the Athlete's transaction, which
 * only the jobs Worker's login may, keeping the Athlete's User in app.user_id.
 */
export const mirrorThresholdsIn = async (
  { tx, athleteId }: AthleteScope,
  thresholds: Thresholds,
  at: Date
): Promise<void> => {
  if (!canCarry(thresholds))
    throw new ThresholdsRefused('Thresholds the Update cannot carry.')
  // Two Syncs at once, such as a webhook's and the nightly one, would both read the same latest changes and add one twice.
  await tx.execute(
    sql`select pg_advisory_xact_lock(${LOCK_SPACE}, hashtext(${athleteId}))`
  )
  await tx.execute(sql`set local role trainwise_mirror`)
  const latest = await tx
    .selectDistinctOn([thresholdHistory.sport, thresholdHistory.measure], {
      sport: thresholdHistory.sport,
      measure: thresholdHistory.measure,
      value: thresholdHistory.value,
      setAt: thresholdHistory.setAt,
    })
    .from(thresholdHistory)
    .where(eq(thresholdHistory.athleteId, athleteId))
    .orderBy(
      thresholdHistory.sport,
      thresholdHistory.measure,
      desc(thresholdHistory.setAt)
    )
  // Never from an Activity's own Threshold, which reaches further back but may not be the one in force then.
  const changes = thresholdChangesOf(latest, thresholds, at)
  if (changes.length > 0)
    await tx
      .insert(thresholdHistory)
      .values(changes.map((change) => ({ athleteId, ...change })))
  const sports = thresholds.sports.map((each) => each.sport)
  await tx
    .delete(sportThresholds)
    .where(
      and(
        eq(sportThresholds.athleteId, athleteId),
        sports.length === 0
          ? undefined
          : notInArray(sportThresholds.sport, sports)
      )
    )
  for (const each of thresholds.sports) {
    const row = {
      thresholdPace: each.thresholdPace,
      thresholdPower: each.thresholdPower,
      thresholdHeartRate: each.thresholdHeartRate,
      maxHeartRate: each.maxHeartRate,
      paceZones: [...each.paceZones],
      powerZones: [...each.powerZones],
      heartRateZones: [...each.heartRateZones],
      setAt: each.setAt,
    }
    await tx
      .insert(sportThresholds)
      .values({ athleteId, sport: each.sport, ...row })
      .onConflictDoUpdate({
        target: [sportThresholds.athleteId, sportThresholds.sport],
        set: row,
      })
  }
  const updated = await tx
    .update(athleteProfiles)
    .set({
      restingHeartRate: thresholds.restingHeartRate,
      weightKilograms: thresholds.weightKilograms,
      thresholdsMirroredAt: at,
    })
    .where(eq(athleteProfiles.athleteId, athleteId))
    .returning({ athleteId: athleteProfiles.athleteId })
  if (updated.length === 0)
    throw new Error('The Athlete Profile to mirror into cannot be found.')
}
