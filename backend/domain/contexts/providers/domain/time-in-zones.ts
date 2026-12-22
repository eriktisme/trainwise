import { ZONE_KIND_OF_INTENSITY, type ZoneKind } from '@repo/contracts'

import type {
  Sport,
  TimeInZones,
  ZoneMeasure,
} from '@/domain/contexts/training'
import { BANDS, type Intensity } from '@/domain/engine'

import type { IntervalsActivity } from './import'

const KIND_OF: Readonly<Record<Intensity, ZoneKind>> = ZONE_KIND_OF_INTENSITY

const BAND_OF = {
  'heart-rate': 'heartRate',
  pace: 'pace',
  power: 'power',
} as const

/** What a run or ride with none of its Zones recorded, or any other Activity, holds. */
export const NO_TIME_IN_ZONES: TimeInZones = { by: null, zones: [] }

// The lowest share of the Threshold any of the kind's intensities starts at.
const startOf = (kind: ZoneKind, by: ZoneMeasure): number =>
  Math.min(
    ...(Object.keys(BANDS) as Intensity[])
      .filter((intensity) => KIND_OF[intensity] === kind)
      .map((intensity) => BANDS[intensity][BAND_OF[by]][0])
  )

const kindAt = (percent: number, by: ZoneMeasure): ZoneKind =>
  percent >= startOf('hard', by)
    ? 'hard'
    : percent >= startOf('steady', by)
      ? 'steady'
      : 'easy'

// A Zone counts by its middle, as the engine names the Zone a band sits in by the band's middle; a top Zone with no ceiling by its floor.
const zonesOf = (
  by: ZoneMeasure,
  seconds: readonly number[] | undefined,
  ceilings: readonly number[] | undefined
): TimeInZones | undefined => {
  if (
    seconds === undefined ||
    ceilings === undefined ||
    (ceilings.length !== seconds.length &&
      ceilings.length !== seconds.length - 1) ||
    !seconds.some((each) => each > 0)
  )
    return undefined
  return {
    by,
    zones: seconds.map((each, index) => {
      const floor = ceilings[index - 1] ?? 0
      const ceiling = ceilings[index]
      return {
        seconds: Math.max(0, Math.round(each)),
        kind: kindAt(ceiling === undefined ? floor : (floor + ceiling) / 2, by),
      }
    }),
  }
}

/**
 * A run's or ride's time in each Zone as Intervals.icu worked it out, by heart
 * rate, else by pace for a run or power for a ride, each Zone counted as
 * easy, steady or hard by where it sits against the Threshold.
 */
export const timeInZonesOf = (
  listed: IntervalsActivity,
  sport: Sport
): TimeInZones => {
  if (sport !== 'running' && sport !== 'cycling') return NO_TIME_IN_ZONES
  // Heart-rate ceilings come in beats per minute, so without the threshold they were set from they cannot be placed, and pace or power counts instead.
  const lthr = listed.lthr ?? 0
  const heartRate =
    lthr > 0
      ? zonesOf(
          'heart-rate',
          listed.icu_hr_zone_times,
          listed.icu_hr_zones?.map((bpm) => (bpm / lthr) * 100)
        )
      : undefined
  const other =
    sport === 'running'
      ? zonesOf('pace', listed.pace_zone_times, listed.pace_zones)
      : zonesOf(
          'power',
          // Its sweet spot, `SS`, overlaps two Zones; the OpenAPI document gives no other ID's format, so every other entry is taken as a Zone, in order.
          listed.icu_zone_times
            ?.filter(({ id }) => id !== 'SS')
            .map(({ secs }) => secs ?? 0),
          listed.icu_power_zones
        )
  // Heart rate first, since the Zones the plan sets are felt that way too.
  return heartRate ?? other ?? NO_TIME_IN_ZONES
}
