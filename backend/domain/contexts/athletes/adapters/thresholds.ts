import { and, eq, notInArray, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import {
  canCarry,
  type Thresholds,
  ThresholdsRefused,
} from '../domain/thresholds'
import { athleteProfiles, sportThresholds } from './tables'

/*
 * Replaces the Athlete's Thresholds and Zones with what the Provider holds,
 * a Sport it no longer has included. Only trainwise_mirror may write them,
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
  await tx.execute(sql`set local role trainwise_mirror`)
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
