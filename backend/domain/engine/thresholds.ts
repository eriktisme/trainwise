import { byText, type Day, dayNumber } from './days'
import type {
  EnduranceSport,
  HeartRatePace,
  MeasuredActivity,
  ThresholdsInput,
  Zone,
} from './inputs'

/*
 * Spots a Threshold that has likely moved, from several recent Activities,
 * never from one. Its numbers live here rather than in rules.ts, since they
 * change no plan; the README gives the basis of each.
 */

/** How far back an Activity still says where the Threshold is. */
export const THRESHOLD_WINDOW_DAYS = 42
/** How many days must each show the move, so one good day never does. */
export const AGREEING_DAYS = 3
/** The smallest move worth proposing, as a share of the Threshold. */
export const SMALLEST_MOVE = 0.03
/** How many agreeing days make TrainWise highly sure of the move rather than moderately. */
export const SURE_DAYS = 5
/** The threshold power a best 20 minutes points to (Coggan and Allen). */
export const SHARE_OF_20_MINUTES = 0.95
/** How long a run must hold the threshold heart rate for its pace to count. */
export const HELD_SECONDS = 600
// Measuring's heart-rate bands are 5 beats a minute wide around their middle, and so is the window around the threshold heart rate.
const BAND_WIDTH = 5
// How long, as a share of the time at threshold heart rate, the 5 beats either side must hold its pace for the run to have drifted.
const DRIFTED_SHARE = 0.5

export type ThresholdMeasure = 'power' | 'pace'

/** Which Threshold of each Sport the engine watches: a ride's power and a run's pace. */
export const MEASURE_OF: Readonly<Record<EnduranceSport, ThresholdMeasure>> = {
  running: 'pace',
  cycling: 'power',
}

/** What one Activity says the Threshold is: watts, or metres per second. */
export interface ThresholdEvidence {
  readonly activityId: string
  readonly on: Day
  readonly estimate: number
}

/** One Zone's ceiling in the Athlete's own numbers, before and after; null for the top Zone. */
export interface ZoneChange {
  readonly name: string | null
  readonly before: number | null
  readonly after: number | null
}

export interface LikelyThreshold {
  readonly sport: EnduranceSport
  readonly measure: ThresholdMeasure
  readonly current: number
  readonly likely: number
  readonly confidence: 'moderate' | 'high'
  /** The Activities that show it, one a day, newest first. */
  readonly evidence: readonly ThresholdEvidence[]
  readonly zones: readonly ZoneChange[]
}

export const rounded = (measure: ThresholdMeasure, value: number): number =>
  measure === 'power' ? Math.round(value) : Math.round(value * 1000) / 1000

interface Held {
  readonly seconds: number
  readonly metersPerSecond: number
}

// The time and average pace a run held with heart rate from `low` to `high`, each band counted by the share of its 5 beats inside.
const heldBetween = (
  bands: readonly HeartRatePace[],
  low: number,
  high: number
): Held => {
  let seconds = 0
  let meters = 0
  for (const band of bands) {
    const inside =
      Math.max(
        0,
        Math.min(high, band.bpm + BAND_WIDTH / 2) -
          Math.max(low, band.bpm - BAND_WIDTH / 2)
      ) / BAND_WIDTH
    seconds += band.seconds * inside
    meters += band.seconds * inside * band.metersPerSecond
  }
  return { seconds, metersPerSecond: seconds === 0 ? 0 : meters / seconds }
}

/**
 * The pace a run held within 2.5 beats of the threshold heart rate, each
 * band weighted by how much of it falls there, so the window is centred on
 * the threshold heart rate whatever its value; null under 10 minutes held.
 */
export const paceAtThresholdHeartRate = (
  bands: readonly HeartRatePace[],
  thresholdHeartRate: number
): Held | null => {
  const held = heldBetween(
    bands,
    thresholdHeartRate - BAND_WIDTH / 2,
    thresholdHeartRate + BAND_WIDTH / 2
  )
  return held.seconds < HELD_SECONDS ? null : held
}

/*
 * Cardiac drift lifts heart rate through a long even effort without lifting
 * its pace, so the 5 beats either side of the window hold a good share of
 * the time at about the window's pace. In a threshold session, the heart
 * rates either side hold a different pace, the warm-up's, the recoveries' or
 * harder intervals', but for the moments heart rate takes to catch up.
 */
const hasDrifted = (
  bands: readonly HeartRatePace[],
  thresholdHeartRate: number,
  atThreshold: Held
): boolean =>
  [-1, 1].some((side) => {
    const middle = thresholdHeartRate + side * BAND_WIDTH
    const next = heldBetween(
      bands,
      middle - BAND_WIDTH / 2,
      middle + BAND_WIDTH / 2
    )
    return (
      next.seconds >= atThreshold.seconds * DRIFTED_SHARE &&
      Math.abs(next.metersPerSecond / atThreshold.metersPerSecond - 1) <
        SMALLEST_MOVE
    )
  })

interface Estimate {
  readonly estimate: number
  // Drift only ever makes a run look slower, so a drifted run still shows a faster Threshold, never a slower one.
  readonly drifted: boolean
}

/*
 * A ride's best 20 minutes is only a floor: an easy ride says nothing of a
 * lower Threshold, so power only ever moves up. A run's pace at its
 * threshold heart rate says where the Threshold is, either way, unless its
 * heart rate drifted there.
 */
const estimateOf = (
  measure: ThresholdMeasure,
  activity: MeasuredActivity,
  thresholdHeartRate: number | null
): Estimate | null => {
  if (measure === 'power')
    return activity.best20MinutePower !== null && activity.best20MinutePower > 0
      ? {
          estimate: activity.best20MinutePower * SHARE_OF_20_MINUTES,
          drifted: false,
        }
      : null
  if (thresholdHeartRate === null) return null
  const bands = activity.paceByHeartRate ?? []
  const held = paceAtThresholdHeartRate(bands, thresholdHeartRate)
  return held === null
    ? null
    : {
        estimate: held.metersPerSecond,
        drifted: hasDrifted(bands, thresholdHeartRate, held),
      }
}

// The day's strongest evidence in one direction, so a day counts once however many Activities it has.
const bestEachDay = (
  evidence: readonly ThresholdEvidence[],
  better: (a: number, b: number) => boolean
): ThresholdEvidence[] => {
  const days = new Map<Day, ThresholdEvidence>()
  for (const each of evidence) {
    const held = days.get(each.on)
    if (held === undefined || better(each.estimate, held.estimate))
      days.set(each.on, each)
  }
  return [...days.values()]
}

const movedBy = (
  evidence: readonly ThresholdEvidence[],
  current: number,
  up: boolean
): ThresholdEvidence[] => {
  const past = (estimate: number) =>
    up
      ? estimate >= current * (1 + SMALLEST_MOVE)
      : estimate <= current * (1 - SMALLEST_MOVE)
  const agreeing = bestEachDay(evidence, (a, b) => (up ? a > b : a < b))
    .filter(({ estimate }) => past(estimate))
    .toSorted((a, b) =>
      up ? b.estimate - a.estimate : a.estimate - b.estimate
    )
  return agreeing.length >= AGREEING_DAYS ? agreeing : []
}

const zonesOf = (
  zones: readonly Zone[],
  measure: ThresholdMeasure,
  before: number,
  after: number
): ZoneChange[] =>
  zones.map(({ name, upTo }) => ({
    name,
    before: upTo === null ? null : rounded(measure, (before * upTo) / 100),
    after: upTo === null ? null : rounded(measure, (after * upTo) / 100),
  }))

/**
 * Each Threshold that recent Activities show has likely moved, by at least
 * the smallest move, on at least three days since it was last set. The
 * likely value is the third strongest day's, so the two best days alone
 * never set it.
 */
export const likelyThresholds = ({
  today,
  thresholds,
  activities,
}: ThresholdsInput): LikelyThreshold[] => {
  const last = dayNumber(today)
  return thresholds.flatMap((held): LikelyThreshold[] => {
    const measure = MEASURE_OF[held.sport]
    const current =
      measure === 'power' ? held.thresholdPower : held.thresholdPace
    if (current === null || current <= 0) return []
    const evidence = activities
      .filter(
        (activity) =>
          activity.sport === held.sport &&
          dayNumber(activity.on) <= last &&
          dayNumber(activity.on) > last - THRESHOLD_WINDOW_DAYS &&
          (held.setOn === null || activity.on > held.setOn)
      )
      .toSorted((a, b) => byText(a.id, b.id))
      .flatMap((activity) => {
        const read = estimateOf(measure, activity, held.thresholdHeartRate)
        return read === null
          ? []
          : [{ activityId: activity.id, on: activity.on, ...read }]
      })
    const up = movedBy(evidence, current, true)
    const down =
      measure === 'pace'
        ? movedBy(
            evidence.filter(({ drifted }) => !drifted),
            current,
            false
          )
        : []
    // Evidence both ways says nothing sure.
    if (up.length > 0 === down.length > 0) return []
    const agreeing = up.length > 0 ? up : down
    const likely = rounded(measure, agreeing[AGREEING_DAYS - 1]?.estimate ?? 0)
    return [
      {
        sport: held.sport,
        measure,
        current,
        likely,
        confidence: agreeing.length >= SURE_DAYS ? 'high' : 'moderate',
        evidence: agreeing
          .map(({ activityId, on, estimate }) => ({
            activityId,
            on,
            estimate: rounded(measure, estimate),
          }))
          .toSorted((a, b) => byText(b.on, a.on)),
        zones: zonesOf(
          measure === 'power' ? held.powerZones : held.paceZones,
          measure,
          current,
          likely
        ),
      },
    ]
  })
}
