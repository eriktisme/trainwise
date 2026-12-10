/**
 * Each measure TrainWise keeps of a day's Wellness. Two kinds of
 * heart-rate variability are two measures, never one, since RMSSD and SDNN
 * are worked out differently and cannot be compared.
 */
export const MEASURES = [
  'sleep duration',
  'sleep score',
  'sleep quality',
  'resting heart rate',
  'hrv rmssd',
  'hrv sdnn',
] as const

export type Measure = (typeof MEASURES)[number]

interface MeasureRule {
  readonly unit: string
  /** The lowest and highest value a person could plausibly have, both included. */
  readonly plausible: readonly [number, number]
  readonly whole?: boolean
}

const HOUR = 60 * 60

// Wide on purpose: a value outside is kept and marked, so these only catch what no body produces.
export const MEASURE_RULES: Readonly<Record<Measure, MeasureRule>> = {
  'sleep duration': { unit: 'seconds', plausible: [1, 16 * HOUR] },
  'sleep score': { unit: 'score out of 100', plausible: [0, 100] },
  'sleep quality': {
    unit: '1 great, 2 good, 3 average, 4 poor',
    plausible: [1, 4],
    whole: true,
  },
  'resting heart rate': { unit: 'beats per minute', plausible: [25, 120] },
  'hrv rmssd': { unit: 'milliseconds', plausible: [5, 250] },
  'hrv sdnn': { unit: 'milliseconds', plausible: [5, 300] },
}

/** Whether a value is one a person could have, such as a resting heart rate of 48 rather than 4. */
export const isPlausible = (measure: Measure, value: number): boolean => {
  const { plausible, whole } = MEASURE_RULES[measure]
  return (
    value >= plausible[0] &&
    value <= plausible[1] &&
    (whole !== true || Number.isInteger(value))
  )
}

/**
 * One day of Wellness as a Provider holds it, with each value as it was sent.
 * A night's sleep belongs to the local day the Athlete woke on.
 */
export interface ProviderWellnessDay {
  /** The Athlete's local date, as `YYYY-MM-DD`. */
  readonly day: string
  readonly measures: Partial<Readonly<Record<Measure, number>>>
}

/** Where a day of Wellness came from: the Provider and the Athlete's account there. */
export interface WellnessSource {
  readonly provider: string
  readonly account: string
}

/** The days a Provider was asked about, both included, as the Athlete's local dates. */
export interface WellnessWindow {
  readonly oldest: string
  readonly newest: string
}

/** One answer from a Provider: the days it was asked about, and when the request was sent. */
export interface WellnessFetch {
  readonly window: WellnessWindow
  readonly at: Date
}

/** What storing came to; `stale` stored nothing, since a fetch sent later was stored first. */
export type Recording =
  | { readonly outcome: 'stored'; readonly changed: number }
  | { readonly outcome: 'stale' }

/** One measure of one day, as TrainWise keeps it. */
export interface WellnessValue {
  readonly measure: Measure
  readonly value: number
  readonly unit: string
  /** False for a value no body produces, which is kept as sent but should not be trusted. */
  readonly plausible: boolean
  readonly provider: string
}

export interface WellnessDay {
  readonly day: string
  readonly values: readonly WellnessValue[]
}
