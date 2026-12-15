import { z } from 'zod'

import type {
  SportThresholds,
  ThresholdSport,
  Thresholds,
  Zone,
} from '@/domain/contexts/athletes'

/*
 * The parts of Intervals.icu's WithSportSettings that hold Thresholds and
 * Zones, from its OpenAPI document at https://intervals.icu/api/v1/docs.
 * Every field is optional there, so each may be missing or null.
 */
const numbers = z.array(z.number()).nullish()
const names = z.array(z.string()).nullish()

const SportSettings = z.object({
  types: z.array(z.string()).nullish(),
  ftp: z.number().nullish(),
  lthr: z.number().nullish(),
  max_hr: z.number().nullish(),
  threshold_pace: z.number().nullish(),
  power_zones: numbers,
  power_zone_names: names,
  hr_zones: numbers,
  hr_zone_names: names,
  pace_zones: numbers,
  pace_zone_names: names,
  updated: z.string().nullish(),
})

export const IntervalsAthlete = z.object({
  icu_resting_hr: z.number().nullish(),
  // In kilograms, whatever unit the Athlete reads it in.
  icu_weight: z.number().nullish(),
  sportSettings: z.array(SportSettings).nullish(),
})

export type IntervalsAthlete = z.infer<typeof IntervalsAthlete>

// The Intervals.icu activity type each Sport's settings are found by.
const TYPE_OF: Readonly<Record<ThresholdSport, string>> = {
  running: 'Run',
  cycling: 'Ride',
}

// Intervals.icu marks the top Zone, which has no ceiling, with 999.
const NO_CEILING = 999

// Zero or less is how Intervals.icu says a value was never set; anything not a finite number is kept as none too.
const positive = (value: number | null | undefined): number | null =>
  value == null || !Number.isFinite(value) || value <= 0 ? null : value

// Watts and beats per minute are whole numbers in the Athlete Profile.
const whole = (value: number | null | undefined): number | null => {
  const kept = positive(value)
  return kept === null ? null : Math.max(1, Math.round(kept))
}

/*
 * A ceiling of zero or less, or one not above the Zone before it, cannot be
 * a band, so that Zone is left out rather than stored as something no screen
 * can draw; the top Zone, with no ceiling, is kept.
 */
const zonesOf = (
  ceilings: readonly number[] | null | undefined,
  zoneNames: readonly string[] | null | undefined
): Zone[] => {
  const zones: Zone[] = []
  let below = 0
  for (const [index, ceiling] of (ceilings ?? []).entries()) {
    if (below === Number.POSITIVE_INFINITY) break
    const upTo = ceiling >= NO_CEILING ? null : positive(ceiling)
    if (upTo !== null && upTo <= below) continue
    if (upTo === null && ceiling < NO_CEILING) continue
    zones.push({ name: zoneNames?.[index] ?? null, upTo })
    below = upTo ?? Number.POSITIVE_INFINITY
  }
  return zones
}

const dateOf = (value: string | null | undefined): Date | null => {
  if (value == null) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at
}

/** The Athlete's Thresholds and Zones, exactly as Intervals.icu holds them for running and cycling. */
export const thresholdsFromIntervals = (
  athlete: IntervalsAthlete
): Thresholds => {
  const sports: SportThresholds[] = []
  for (const [sport, type] of Object.entries(TYPE_OF) as [
    ThresholdSport,
    string,
  ][]) {
    const settings = athlete.sportSettings?.find((each) =>
      each.types?.includes(type)
    )
    if (settings === undefined) continue
    sports.push({
      sport,
      thresholdPace: positive(settings.threshold_pace),
      thresholdPower: whole(settings.ftp),
      thresholdHeartRate: whole(settings.lthr),
      maxHeartRate: whole(settings.max_hr),
      paceZones: zonesOf(settings.pace_zones, settings.pace_zone_names),
      powerZones: zonesOf(settings.power_zones, settings.power_zone_names),
      heartRateZones: zonesOf(settings.hr_zones, settings.hr_zone_names),
      setAt: dateOf(settings.updated),
    })
  }
  const weight = positive(athlete.icu_weight)
  return {
    restingHeartRate: whole(athlete.icu_resting_hr),
    // To 100 g, as a scale shows it.
    weightKilograms: weight === null ? null : Math.round(weight * 10) / 10,
    sports,
  }
}
