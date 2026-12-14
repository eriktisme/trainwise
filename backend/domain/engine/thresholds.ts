import { byText, type Day, dayNumber } from './days'
import type {
  EnduranceSport,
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
// A heart-rate band is 5 beats a minute wide around its middle.
const BAND_HALF_WIDTH = 2.5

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

/*
 * A ride's best 20 minutes is only a floor: an easy ride says nothing of a
 * lower Threshold, so power only ever moves up. A run's pace at its
 * threshold heart rate says where the Threshold is, either way.
 */
const estimateOf = (
  measure: ThresholdMeasure,
  activity: MeasuredActivity,
  thresholdHeartRate: number | null
): number | null => {
  if (measure === 'power')
    return activity.best20MinutePower !== null && activity.best20MinutePower > 0
      ? activity.best20MinutePower * SHARE_OF_20_MINUTES
      : null
  if (thresholdHeartRate === null) return null
  const held = (activity.paceByHeartRate ?? []).filter(
    ({ bpm }) => Math.abs(bpm - thresholdHeartRate) <= BAND_HALF_WIDTH
  )
  const seconds = held.reduce((sum, band) => sum + band.seconds, 0)
  if (seconds < HELD_SECONDS) return null
  return (
    held.reduce((sum, band) => sum + band.metersPerSecond * band.seconds, 0) /
    seconds
  )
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
        const estimate = estimateOf(measure, activity, held.thresholdHeartRate)
        return estimate === null
          ? []
          : [{ activityId: activity.id, on: activity.on, estimate }]
      })
    const up = movedBy(evidence, current, true)
    const down = measure === 'pace' ? movedBy(evidence, current, false) : []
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
          .map((each) => ({
            ...each,
            estimate: rounded(measure, each.estimate),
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
