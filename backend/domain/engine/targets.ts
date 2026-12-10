import type { EnduranceSport, SportThresholds, Zone } from './inputs'
import { BANDS, type Intensity } from './intensity'
import type { Range, Targets, ZoneLabel } from './plan'

export const zoneAt = (
  zones: readonly Zone[],
  value: number,
  kind: ZoneLabel['kind']
): ZoneLabel | null => {
  const index = zones.findIndex(
    (zone) => zone.upTo === null || value <= zone.upTo
  )
  if (index === -1) return null
  return { kind, number: index + 1, name: zones[index]?.name ?? null }
}

const percentOf = (
  value: number,
  [low, high]: readonly [number, number]
): Range => ({
  low: Math.round((value * low) / 100),
  high: Math.round((value * high) / 100),
})

const middle = ([low, high]: readonly [number, number]): number =>
  (low + high) / 2

/** Sets a band in the Athlete's own numbers, from their Threshold, and names the Zone of theirs it sits in. */
export const targetsFor = (
  sport: EnduranceSport,
  intensity: Intensity,
  thresholds: SportThresholds | undefined
): Targets => {
  const band = BANDS[intensity]
  if (thresholds === undefined)
    return { power: null, pace: null, heartRate: null, zone: null }
  const { thresholdPower, thresholdPace, thresholdHeartRate } = thresholds
  const power =
    sport === 'cycling' && thresholdPower !== null
      ? percentOf(thresholdPower, band.power)
      : null
  // A higher share of threshold speed is fewer seconds per kilometre.
  const pace =
    sport === 'running' && thresholdPace !== null
      ? {
          low: Math.round(1000 / ((thresholdPace * band.pace[1]) / 100)),
          high: Math.round(1000 / ((thresholdPace * band.pace[0]) / 100)),
        }
      : null
  const heartRate =
    thresholdHeartRate === null
      ? null
      : percentOf(thresholdHeartRate, band.heartRate)
  const zone =
    power !== null
      ? zoneAt(thresholds.powerZones, middle(band.power), 'power')
      : pace !== null
        ? zoneAt(thresholds.paceZones, middle(band.pace), 'pace')
        : heartRate !== null
          ? zoneAt(
              thresholds.heartRateZones,
              (heartRate.low + heartRate.high) / 2,
              'heart-rate'
            )
          : null
  return { power, pace, heartRate, zone }
}

export const hasTargets = (targets: Targets): boolean =>
  targets.power !== null || targets.pace !== null || targets.heartRate !== null
