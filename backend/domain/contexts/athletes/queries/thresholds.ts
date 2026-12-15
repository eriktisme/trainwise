import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { type MirroredThresholds, THRESHOLD_SPORTS } from '../domain/thresholds'
import { athleteProfiles, sportThresholds } from '../adapters/tables'

/** The Athlete's Thresholds and Zones, or undefined before they were first copied from a Provider. */
export const thresholdsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<MirroredThresholds | undefined> => {
  const [profile] = await tx
    .select({
      restingHeartRate: athleteProfiles.restingHeartRate,
      weightKilograms: athleteProfiles.weightKilograms,
      mirroredAt: athleteProfiles.thresholdsMirroredAt,
    })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.athleteId, athleteId))
  if (profile?.mirroredAt == null) return undefined
  const sports = await tx
    .select({
      sport: sportThresholds.sport,
      thresholdPace: sportThresholds.thresholdPace,
      thresholdPower: sportThresholds.thresholdPower,
      thresholdHeartRate: sportThresholds.thresholdHeartRate,
      maxHeartRate: sportThresholds.maxHeartRate,
      paceZones: sportThresholds.paceZones,
      powerZones: sportThresholds.powerZones,
      heartRateZones: sportThresholds.heartRateZones,
      setAt: sportThresholds.setAt,
    })
    .from(sportThresholds)
    .where(eq(sportThresholds.athleteId, athleteId))
  return {
    restingHeartRate: profile.restingHeartRate,
    weightKilograms: profile.weightKilograms,
    mirroredAt: profile.mirroredAt,
    sports: sports.toSorted(
      (a, b) =>
        THRESHOLD_SPORTS.indexOf(a.sport) - THRESHOLD_SPORTS.indexOf(b.sport)
    ),
  }
}
