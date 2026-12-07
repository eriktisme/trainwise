import { z } from 'zod'

/** The Sports whose Thresholds and Zones the Athlete Profile holds. */
export const ThresholdSport = z.enum(['running', 'cycling'])

export type ThresholdSport = z.infer<typeof ThresholdSport>

/**
 * One Zone, by the top of its band in its kind's unit: percent of the
 * threshold pace or power, or beats per minute. The top Zone may have no
 * ceiling, which is null.
 */
export const Zone = z.object({
  name: z.string().nullable(),
  upTo: z.number().positive().nullable(),
})

export type Zone = z.infer<typeof Zone>

/** A Sport's Thresholds and Zones, exactly as Intervals.icu holds them; a value it has none for is null. */
export const SportThresholds = z.object({
  sport: ThresholdSport,
  /** In metres per second, as Intervals.icu keeps it. */
  thresholdPace: z.number().positive().nullable(),
  /** In watts. */
  thresholdPower: z.int().positive().nullable(),
  thresholdHeartRate: z.int().positive().nullable(),
  maxHeartRate: z.int().positive().nullable(),
  /** Ceilings in percent of the threshold pace, slowest first. */
  paceZones: z.array(Zone),
  /** Ceilings in percent of the threshold power, easiest first. */
  powerZones: z.array(Zone),
  /** Ceilings in beats per minute, lowest first. */
  heartRateZones: z.array(Zone),
  /** When they last changed at Intervals.icu, as an ISO 8601 time in UTC, if it says. */
  setAt: z.iso.datetime().nullable(),
})

export type SportThresholds = z.infer<typeof SportThresholds>

/** The Athlete's Thresholds and Zones, whole, and when TrainWise last copied them from Intervals.icu. */
export const Thresholds = z.object({
  restingHeartRate: z.int().positive().nullable(),
  sports: z.array(SportThresholds),
  mirroredAt: z.iso.datetime(),
})

export type Thresholds = z.infer<typeof Thresholds>
