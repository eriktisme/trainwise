import type { HeartRatePace } from '@/domain/contexts/training'

/** An Activity's streams as Intervals.icu records them, one reading a sample, null where the device had none. */
export interface IntervalsStreams {
  /** Seconds since the start; absent when Intervals.icu sends none, and then a sample is a second. */
  readonly time?: readonly (number | null)[]
  readonly heartrate?: readonly (number | null)[]
  /** Speed in metres per second, smoothed by Intervals.icu. */
  readonly velocity_smooth?: readonly (number | null)[]
  /** Power in watts, a ride's with a power meter. */
  readonly watts?: readonly (number | null)[]
}

/** The streams pace at a heart rate and heart-rate drift are worked out from, as they are asked of Intervals.icu. */
export const MEASURED_STREAMS = [
  'time',
  'heartrate',
  'velocity_smooth',
  'watts',
] as const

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

interface Half {
  seconds: number
  beats: number
  done: number
}

// Each half needs this long to say how heart rate held, so a run shorter than about 50 minutes has no drift.
const SHORTEST_HALF_SECONDS = 20 * 60

/*
 * How far heart rate drifted over a run's or ride's second half against its
 * first, for the same pace or power: how far the speed, or power, per beat
 * of the second half fell below the first's, as a share such as 0.03.
 * Counts what pace at a heart rate counts, after the first 10 minutes and
 * without pauses, walking or, for a ride, coasting. Null when either half
 * is shorter than 20 minutes, or the streams have no heart rate.
 */
export const heartRateDriftOf = (
  streams: IntervalsStreams,
  sport: 'running' | 'cycling'
): number | null => {
  const heart = streams.heartrate ?? []
  const output =
    (sport === 'running' ? streams.velocity_smooth : streams.watts) ?? []
  const timeAt = (index: number) =>
    reading(streams.time?.[index]) ?? (streams.time === undefined ? index : NaN)
  const samples: { seconds: number; bpm: number; output: number }[] = []
  for (let index = 1; index < heart.length; index += 1) {
    const gap = timeAt(index) - timeAt(index - 1)
    const bpm = reading(heart[index])
    const value = reading(output[index])
    if (
      !(gap > 0 && gap <= LONGEST_GAP_SECONDS) ||
      timeAt(index) < WARM_UP_SECONDS ||
      bpm === undefined ||
      bpm <= 0 ||
      value === undefined ||
      value < (sport === 'running' ? SLOWEST_RUNNING : 1)
    )
      continue
    samples.push({ seconds: gap, bpm, output: value })
  }
  const total = samples.reduce((sum, each) => sum + each.seconds, 0)
  const halves: [Half, Half] = [
    { seconds: 0, beats: 0, done: 0 },
    { seconds: 0, beats: 0, done: 0 },
  ]
  let counted = 0
  for (const each of samples) {
    const half = halves[counted < total / 2 ? 0 : 1]
    half.seconds += each.seconds
    half.beats += each.bpm * each.seconds
    half.done += each.output * each.seconds
    counted += each.seconds
  }
  const [first, second] = halves
  if (
    first.seconds < SHORTEST_HALF_SECONDS ||
    second.seconds < SHORTEST_HALF_SECONDS ||
    second.done <= 0
  )
    return null
  // Friel's aerobic decoupling: the share the second half's output per beat fell below the first's.
  const drift = 1 - second.done / second.beats / (first.done / first.beats)
  return Math.round(drift * 1000) / 1000
}
