import type { ActivityInterval } from './activity'
import type { Band, PlannedStep, PlannedWorkout } from './workout'

/** Less than planned (shorter, slower, lower), on target, or more. */
export type Verdict = 'under' | 'on-target' | 'over'

/** An amount planned and done, such as time or Training Load. */
export interface Amount {
  readonly planned: number
  readonly done: number
  readonly verdict: Verdict
}

/** A band planned and the average done; pace in seconds per kilometre. */
export interface InBand extends Band {
  readonly done: number
  readonly verdict: Verdict
}

/** One planned step next to the part of the Activity that carried it out; every measure is null where nothing was recorded. */
export interface StepComparison {
  readonly kind: PlannedStep['kind']
  readonly time: Amount | null
  readonly pace: InBand | null
  readonly power: InBand | null
  readonly heartRate: InBand | null
  readonly trainingLoad: Amount | null
  /** What was done whatever was planned, which a Threshold Test with no targets is read from; absent from a comparison stored before it was kept. */
  readonly distanceMeters?: number | null
  readonly averageHeartRate?: number | null
}

/** How an Activity compares with the Workout it carried out. */
export interface Comparison {
  readonly completion: 'completed' | 'partly-completed'
  /** Null for a Goal Event, which has no planned time or load. */
  readonly time: Amount | null
  readonly trainingLoad: Amount | null
  /** Null when the Provider sent no intervals and the Workout has more than one step. */
  readonly steps: readonly StepComparison[] | null
}

/** What matching reads of an Activity. */
export interface DoneActivity {
  readonly seconds: number
  readonly distanceMeters: number | null
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  readonly trainingLoad: number
  readonly intervals: readonly ActivityInterval[] | null
}

// Within a tenth either way counts as on target for time and load.
const AMOUNT_TOLERANCE = 0.1
// Under four fifths of the time, or fewer repeats than planned, is partly completed.
export const COMPLETED_SHARE = 0.8

const amount = (planned: number, done: number): Amount => ({
  planned,
  done,
  verdict:
    done < planned * (1 - AMOUNT_TOLERANCE)
      ? 'under'
      : done > planned * (1 + AMOUNT_TOLERANCE)
        ? 'over'
        : 'on-target',
})

const inBand = (
  band: Band | null,
  done: number | null,
  // Pace is seconds per kilometre, so a higher number is less effort.
  lowerIsMore = false
): InBand | null => {
  if (band === null || done === null) return null
  const below: Verdict = lowerIsMore ? 'over' : 'under'
  const above: Verdict = lowerIsMore ? 'under' : 'over'
  return {
    ...band,
    done,
    verdict: done < band.low ? below : done > band.high ? above : 'on-target',
  }
}

const paceOf = (seconds: number, meters: number | null): number | null =>
  meters === null || meters <= 0 ? null : Math.round(seconds / (meters / 1000))

type Done = Omit<DoneActivity, 'intervals' | 'trainingLoad'> & {
  readonly trainingLoad: number | null
}

const compareStep = (step: PlannedStep, done: Done): StepComparison => ({
  kind: step.kind,
  time: amount(step.seconds, done.seconds),
  pace: inBand(step.pace, paceOf(done.seconds, done.distanceMeters), true),
  power: inBand(step.power, done.averagePower),
  heartRate: inBand(step.heartRate, done.averageHeartRate),
  trainingLoad:
    done.trainingLoad === null
      ? null
      : amount(Math.round(step.trainingLoad), done.trainingLoad),
  distanceMeters: done.distanceMeters,
  averageHeartRate: done.averageHeartRate,
})

const notDone = (step: PlannedStep): StepComparison => ({
  kind: step.kind,
  time: null,
  pace: null,
  power: null,
  heartRate: null,
  trainingLoad: null,
})

// An average over the seconds of each part that has the reading; null when none has.
const averageOver = (
  shares: readonly { readonly seconds: number; readonly value: number | null }[]
): number | null => {
  const read = shares.filter((share) => share.value !== null)
  const seconds = read.reduce((sum, share) => sum + share.seconds, 0)
  return seconds === 0
    ? null
    : Math.round(
        read.reduce(
          (sum, share) => sum + share.seconds * (share.value ?? 0),
          0
        ) / seconds
      )
}

// A total of each part's share of it; null when a part that overlaps has none.
const totalOver = (
  shares: readonly { readonly share: number; readonly value: number | null }[]
): number | null =>
  shares.some((share) => share.value === null)
    ? null
    : Math.round(
        shares.reduce((sum, share) => sum + share.share * (share.value ?? 0), 0)
      )

/*
 * Lays the planned steps along the Activity, stretched to the time it
 * took, and gives each step what was done in its stretch, since laps a
 * watch splits by the kilometre end where they fall, not where a step does.
 */
const byTime = (
  steps: readonly PlannedStep[],
  parts: readonly ActivityInterval[]
): StepComparison[] => {
  const planned = steps.reduce((sum, step) => sum + step.seconds, 0)
  const took = parts.reduce((sum, part) => sum + part.seconds, 0)
  const stretch = planned === 0 ? 0 : took / planned
  let from = 0
  return steps.map((step) => {
    const to = from + step.seconds * stretch
    let start = 0
    const overlaps = parts.flatMap((part) => {
      const end = start + part.seconds
      const seconds = Math.min(end, to) - Math.max(start, from)
      start = end
      return seconds > 0
        ? [{ part, seconds, share: seconds / part.seconds }]
        : []
    })
    from = to
    if (overlaps.length === 0) return notDone(step)
    return compareStep(step, {
      seconds: Math.round(
        overlaps.reduce((sum, each) => sum + each.seconds, 0)
      ),
      distanceMeters: totalOver(
        overlaps.map((each) => ({
          share: each.share,
          value: each.part.distanceMeters,
        }))
      ),
      averageHeartRate: averageOver(
        overlaps.map((each) => ({
          seconds: each.seconds,
          value: each.part.averageHeartRate,
        }))
      ),
      averagePower: averageOver(
        overlaps.map((each) => ({
          seconds: each.seconds,
          value: each.part.averagePower,
        }))
      ),
      trainingLoad: totalOver(
        overlaps.map((each) => ({
          share: each.share,
          value: each.part.trainingLoad,
        }))
      ),
    })
  })
}

/*
 * Pairs each planned step with the part of the Activity that carried it
 * out: one step with the whole Activity, steps one for one when the
 * Provider told apart as many parts as were planned, each planned repeat
 * with the next part done as work when it told work from rest, and
 * otherwise each step with its stretch of the Activity.
 */
const compareSteps = (
  steps: readonly PlannedStep[],
  activity: DoneActivity
): StepComparison[] | null => {
  const [only] = steps
  if (steps.length === 1 && only !== undefined)
    return [compareStep(only, activity)]
  const intervals = partsOf(activity)
  if (intervals === null || steps.length === 0) return null
  if (intervals.length === steps.length)
    return steps.map((step, index) => {
      const part = intervals[index]
      return part === undefined ? notDone(step) : compareStep(step, part)
    })
  if (!toldApart(intervals)) return byTime(steps, intervals)
  const work = intervals.filter((part) => part.kind === 'work')
  let next = 0
  return steps.map((step) => {
    if (step.kind !== 'work') return notDone(step)
    const part = work[next]
    next += 1
    return part === undefined ? notDone(step) : compareStep(step, part)
  })
}

export const workRepeatsOf = (workout: PlannedWorkout): number =>
  workout.steps.filter((step) => step.kind === 'work').length

// No parts told apart is no intervals at all, rather than nothing done.
const partsOf = (activity: DoneActivity): readonly ActivityInterval[] | null =>
  activity.intervals === null || activity.intervals.length === 0
    ? null
    : activity.intervals

// Parts all of one kind, such as a watch's laps by the kilometre, say nothing of which were the repeats.
const toldApart = (parts: readonly ActivityInterval[]): boolean =>
  new Set(parts.map((part) => part.kind)).size > 1

export const workDoneIn = (activity: DoneActivity): number | null => {
  const parts = partsOf(activity)
  return parts === null || !toldApart(parts)
    ? null
    : parts.filter((part) => part.kind === 'work').length
}

/** Compares an Activity with the Workout it carried out, as a whole and step by step. */
export const compare = (
  workout: PlannedWorkout,
  activity: DoneActivity
): Comparison => {
  const steps = compareSteps(workout.steps, activity)
  if (workout.seconds === null)
    return { completion: 'completed', time: null, trainingLoad: null, steps }
  const repeatsDone = workDoneIn(activity)
  const short =
    activity.seconds < workout.seconds * COMPLETED_SHARE ||
    (repeatsDone !== null &&
      workRepeatsOf(workout) > 1 &&
      repeatsDone < workRepeatsOf(workout))
  return {
    completion: short ? 'partly-completed' : 'completed',
    time: amount(workout.seconds, activity.seconds),
    trainingLoad:
      workout.trainingLoad === null
        ? null
        : amount(workout.trainingLoad, activity.trainingLoad),
    steps,
  }
}
