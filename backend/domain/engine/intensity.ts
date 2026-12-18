export type Intensity =
  | 'recovery'
  | 'endurance'
  | 'tempo'
  | 'sweet-spot'
  | 'threshold'
  | 'vo2max'

export interface Band {
  /** Percent of threshold power, low to high. */
  readonly power: readonly [number, number]
  /** Percent of threshold speed, low to high, so a higher number is a faster pace. */
  readonly pace: readonly [number, number]
  /** Percent of threshold heart rate. */
  readonly heartRate: readonly [number, number]
  /** Share of the Threshold the Training Load is worked out at. */
  readonly factor: number
}

// Close to Intervals.icu's default seven Zones, so a band lands inside one of the Athlete's own.
export const BANDS: Readonly<Record<Intensity, Band>> = {
  recovery: {
    power: [45, 55],
    pace: [70, 77],
    heartRate: [70, 80],
    factor: 0.55,
  },
  endurance: {
    power: [56, 75],
    pace: [78, 87],
    heartRate: [81, 89],
    factor: 0.68,
  },
  tempo: {
    power: [76, 87],
    pace: [88, 94],
    heartRate: [90, 93],
    factor: 0.83,
  },
  'sweet-spot': {
    power: [88, 94],
    pace: [91, 95],
    heartRate: [91, 94],
    factor: 0.91,
  },
  threshold: {
    power: [95, 105],
    pace: [96, 102],
    heartRate: [95, 100],
    factor: 1,
  },
  vo2max: {
    power: [106, 120],
    pace: [103, 111],
    heartRate: [100, 106],
    factor: 1.1,
  },
}

/** Training Load as hours times the share of Threshold squared times 100, the scale Intervals.icu uses. */
export const loadOf = (minutes: number, factor: number): number =>
  (minutes / 60) * factor * factor * 100

export const STRENGTH_FACTOR = 0.65

// Holds without weight, lighter than a recovery spin; our choice, as no source gives one.
export const MOBILITY_FACTOR = 0.4

export const ENDURANCE_LOAD_PER_MINUTE = loadOf(1, BANDS.endurance.factor)
