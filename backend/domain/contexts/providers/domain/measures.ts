import type { HeartRatePace } from '@/domain/contexts/training'

/** An Activity's streams as Intervals.icu records them, one reading a sample, null where the device had none. */
export interface IntervalsStreams {
  /** Seconds since the start; absent when Intervals.icu sends none, and then a sample is a second. */
  readonly time?: readonly (number | null)[]
  readonly heartrate?: readonly (number | null)[]
  /** Speed in metres per second, smoothed by Intervals.icu. */
  readonly velocity_smooth?: readonly (number | null)[]
}

/** The streams pace at a heart rate is worked out from, as they are asked of Intervals.icu. */
export const PACE_STREAMS = ['time', 'heartrate', 'velocity_smooth'] as const

// Heart rate lags behind pace at the start, so the warm-up would read as fast for its heart rate.
const WARM_UP_SECONDS = 10 * 60
// Slower than this is walking or standing, which says nothing about running fitness.
const SLOWEST_RUNNING = 1.5
// A gap longer than this is a pause, such as at a crossing, and is not counted.
const LONGEST_GAP_SECONDS = 10
const BAND_BPM = 5
// Less than this in a band is too little to call a pace.
const SHORTEST_BAND_SECONDS = 120

const reading = (value: number | null | undefined): number | undefined =>
  value === null || value === undefined || !Number.isFinite(value)
    ? undefined
    : value

/*
 * The pace a run held at each heart rate, in bands 5 beats per minute wide,
 * from its streams: every running sample after the first 10 minutes, with the
 * time spent in each band and the average speed over it. A band holds at
 * least 2 minutes, so one passing spike is never called a pace. Null when no
 * band does, such as a run without heart rate.
 */
export const paceByHeartRateOf = (
  streams: IntervalsStreams
): HeartRatePace[] | null => {
  const heart = streams.heartrate ?? []
  const speed = streams.velocity_smooth ?? []
  const timeAt = (index: number) =>
    reading(streams.time?.[index]) ?? (streams.time === undefined ? index : NaN)
  const bands = new Map<number, { seconds: number; meters: number }>()
  for (let index = 1; index < heart.length; index += 1) {
    const gap = timeAt(index) - timeAt(index - 1)
    const bpm = reading(heart[index])
    const metersPerSecond = reading(speed[index])
    if (
      !(gap > 0 && gap <= LONGEST_GAP_SECONDS) ||
      timeAt(index) < WARM_UP_SECONDS ||
      bpm === undefined ||
      bpm <= 0 ||
      metersPerSecond === undefined ||
      metersPerSecond < SLOWEST_RUNNING
    )
      continue
    const band = Math.round(bpm / BAND_BPM) * BAND_BPM
    const held = bands.get(band) ?? { seconds: 0, meters: 0 }
    bands.set(band, {
      seconds: held.seconds + gap,
      meters: held.meters + metersPerSecond * gap,
    })
  }
  const paces = [...bands]
    .filter(([, held]) => held.seconds >= SHORTEST_BAND_SECONDS)
    .toSorted(([a], [b]) => a - b)
    .map(([bpm, held]) => ({
      bpm,
      seconds: Math.round(held.seconds),
      metersPerSecond: Math.round((held.meters / held.seconds) * 1000) / 1000,
    }))
  return paces.length === 0 ? null : paces
}
