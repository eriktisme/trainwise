import type { Thresholds, Zone } from '@/domain/contexts/athletes'

import type { Body } from './roster'

/*
 * Intervals.icu's default Zones, so a Synthetic Athlete's profile reads like
 * a connected Athlete's: seven power and pace Zones as a share of the
 * Threshold, and seven heart-rate Zones from it, in beats per minute.
 */
const POWER = [55, 75, 90, 105, 120, 150, null]
const POWER_NAMES = [
  'Active Recovery',
  'Endurance',
  'Tempo',
  'Threshold',
  'VO2 Max',
  'Anaerobic',
  'Neuromuscular',
]
const PACE = [77.5, 87.7, 94.3, 100, 103.4, 111.5, null]
const PACE_NAMES = [
  'Zone 1',
  'Zone 2',
  'Zone 3',
  'Zone 4',
  'Zone 5a',
  'Zone 5b',
  'Zone 5c',
]
const HEART_RATE_SHARES = [0.81, 0.89, 0.93, 0.99, 1.02, 1.06]
const HEART_RATE_NAMES = [
  'Recovery',
  'Aerobic',
  'Tempo',
  'SubThreshold',
  'SuperThreshold',
  'Aerobic Capacity',
  'Anaerobic',
]
// Heart rate runs a little lower on the bike than on foot for the same effort.
const RIDE_HEART_RATE_OFFSET = 7
const DAY_MS = 24 * 60 * 60 * 1000

const zones = (
  ceilings: readonly (number | null)[],
  names: readonly string[]
): Zone[] =>
  ceilings.map((upTo, index) => ({ name: names[index] ?? null, upTo }))

const heartRateZones = (threshold: number, max: number): Zone[] =>
  zones(
    [...HEART_RATE_SHARES.map((share) => Math.round(threshold * share)), max],
    HEART_RATE_NAMES
  )

/** A Synthetic Athlete's Thresholds and Zones, made from their body, as last set some weeks before `endsOn`. */
export const syntheticThresholds = (body: Body, endsOn: Date): Thresholds => {
  const rideThreshold = body.thresholdHeartRate - RIDE_HEART_RATE_OFFSET
  const rideMax = body.maxHeartRate - RIDE_HEART_RATE_OFFSET
  return {
    restingHeartRate: body.restingHeartRate,
    weightKilograms: body.weightKilograms,
    sports: [
      {
        sport: 'running',
        thresholdPace: 1000 / body.thresholdPaceSecondsPerKm,
        thresholdPower: null,
        thresholdHeartRate: body.thresholdHeartRate,
        maxHeartRate: body.maxHeartRate,
        paceZones: zones(PACE, PACE_NAMES),
        powerZones: [],
        heartRateZones: heartRateZones(
          body.thresholdHeartRate,
          body.maxHeartRate
        ),
        setAt: new Date(endsOn.getTime() - 40 * DAY_MS),
      },
      {
        sport: 'cycling',
        thresholdPace: null,
        thresholdPower: body.thresholdPowerWatts,
        thresholdHeartRate: rideThreshold,
        maxHeartRate: rideMax,
        paceZones: [],
        powerZones: zones(POWER, POWER_NAMES),
        heartRateZones: heartRateZones(rideThreshold, rideMax),
        setAt: new Date(endsOn.getTime() - 75 * DAY_MS),
      },
    ],
  }
}
