import type { Measure, ProviderWellnessDay } from '@/domain/contexts/wellness'

/**
 * A day of wellness as Intervals.icu lists it, with only the fields TrainWise
 * reads. Its subjective fields, such as soreness or mood, are left out: the
 * Check-in asks for those itself.
 */
export interface IntervalsWellness {
  /** The Athlete's local date, which a night's sleep is filed under the morning of. */
  readonly id: string
  readonly sleepSecs?: number
  /** The device's own score, out of 100. */
  readonly sleepScore?: number
  /** 1 great, 2 good, 3 average or 4 poor. */
  readonly sleepQuality?: number
  readonly restingHR?: number
  /** Heart-rate variability as RMSSD, in milliseconds. */
  readonly hrv?: number
  /** Heart-rate variability as SDNN, in milliseconds, which some devices report instead. */
  readonly hrvSDNN?: number
}

const MEASURE_OF: Readonly<
  Record<Exclude<keyof IntervalsWellness, 'id'>, Measure>
> = {
  sleepSecs: 'sleep duration',
  sleepScore: 'sleep score',
  sleepQuality: 'sleep quality',
  restingHR: 'resting heart rate',
  hrv: 'hrv rmssd',
  hrvSDNN: 'hrv sdnn',
}

/** The fields asked for, which also leaves out every field with no value. */
export const INTERVALS_WELLNESS_FIELDS: readonly (keyof IntervalsWellness)[] = [
  'id',
  ...(Object.keys(MEASURE_OF) as (keyof typeof MEASURE_OF)[]),
]

/** A day of Intervals.icu's wellness as TrainWise keeps it, each value as sent. */
export const wellnessFromIntervals = (
  listed: IntervalsWellness
): ProviderWellnessDay => ({
  day: listed.id,
  measures: Object.fromEntries(
    Object.entries(MEASURE_OF).flatMap(([field, measure]) => {
      const value = listed[field as keyof typeof MEASURE_OF]
      return value === undefined ? [] : [[measure, value]]
    })
  ),
})
