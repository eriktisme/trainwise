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

const compareStep = (
  step: PlannedStep,
  done: Omit<DoneActivity, 'intervals' | 'trainingLoad'> & {
    readonly trainingLoad: number | null
  }
): StepComparison => ({
  kind: step.kind,
  time: amount(step.seconds, done.seconds),
  pace: inBand(step.pace, paceOf(done.seconds, done.distanceMeters), true),
  power: inBand(step.power, done.averagePower),
  heartRate: inBand(step.heartRate, done.averageHeartRate),
  trainingLoad:
    done.trainingLoad === null
      ? null
      : amount(Math.round(step.trainingLoad), done.trainingLoad),
})

const notDone = (step: PlannedStep): StepComparison => ({
  kind: step.kind,
  time: null,
  pace: null,
  power: null,
  heartRate: null,
  trainingLoad: null,
})

/*
 * Pairs each planned step with the part of the Activity that carried it
 * out: one step with the whole Activity, steps one for one when the
 * Provider told apart as many parts as were planned, and otherwise each
 * planned repeat with the next part done as work.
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

export const workDoneIn = (activity: DoneActivity): number | null =>
  partsOf(activity)?.filter((part) => part.kind === 'work').length ?? null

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
