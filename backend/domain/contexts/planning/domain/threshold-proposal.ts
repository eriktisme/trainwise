import { v5 as uuidv5 } from 'uuid'

import type { MirroredThresholds } from '@/domain/contexts/athletes'
import type { Comparison, StepComparison } from '@/domain/contexts/training'

import {
  AGREEING_DAYS,
  type Day,
  type EnduranceWorkout,
  type LikelyThreshold,
  type MeasuredActivity,
  type SeasonPlan,
  type Step,
  THRESHOLD_WINDOW_DAYS,
  type ThresholdsInput,
} from '@/domain/engine'
import { dayIn, recordedZone } from '@/domain/platform/time-zone'

import { daysBefore } from './season-plan'
import { keyedWorkoutsOf } from './workouts'

// Fixed, so the same evidence always gives the same Threshold Proposal ID.
const THRESHOLD_PROPOSAL_NAMESPACE = '7298de8f-190e-46e4-9eea-c859332ed863'

/** A Threshold that recent Activities show has likely moved, proposed to the Athlete. */
export interface ThresholdProposal extends LikelyThreshold {
  readonly id: string
  /** The keys of the current Season Plan's Workouts after today whose targets are set from it. */
  readonly workoutKeys: readonly string[]
}

/** What an answer to a Threshold Proposal settles: its Threshold, up to the day of its newest evidence. */
export interface ThresholdAnswer {
  readonly proposalId: string
  readonly sport: string
  readonly measure: string
  readonly evidenceThrough: Day
  readonly answer: 'approved' | 'declined'
}

/** The day of its newest evidence. */
export const evidenceThroughOf = (likely: LikelyThreshold): Day =>
  likely.evidence[0]?.on ?? ''

/** Its ID, from the Threshold and its newest evidence, so it holds while older evidence ages out and a newer day makes a new one. */
export const thresholdProposalIdOf = (
  athleteId: string,
  likely: LikelyThreshold
): string =>
  uuidv5(
    `trainwise:${athleteId}:threshold:${likely.sport}:${likely.measure}:${evidenceThroughOf(likely)}`,
    THRESHOLD_PROPOSAL_NAMESPACE
  )

/** Whether an earlier answer covers it: TrainWise asks again only once as many days after that answer's evidence show the move as it took to propose it, or a Threshold Test after it does. */
export const isAnswered = (
  likely: LikelyThreshold,
  answers: readonly ThresholdAnswer[]
): boolean =>
  answers.some((answer) => {
    const later = likely.evidence.filter(
      ({ on }) => on > answer.evidenceThrough
    )
    return (
      answer.sport === likely.sport &&
      answer.measure === likely.measure &&
      later.length < AGREEING_DAYS &&
      !later.some(({ test }) => test === true)
    )
  })

const stepsOf = ({ warmUp, main, coolDown }: EnduranceWorkout): Step[] => [
  ...(warmUp === null ? [] : [warmUp]),
  ...('repeats' in main
    ? [main.work, ...(main.recovery === null ? [] : [main.recovery])]
    : [main]),
  ...(coolDown === null ? [] : [coolDown]),
]

/** The keys of the plan's Workouts after today in the Sport whose targets are set from the Threshold, or will be from a first one. */
export const workoutsSetBy = (
  plan: SeasonPlan,
  sport: LikelyThreshold['sport'],
  measure: LikelyThreshold['measure'],
  today: Day,
  first: boolean
): string[] => {
  const target = measure === 'heart rate' ? 'heartRate' : measure
  return keyedWorkoutsOf(plan).flatMap(({ key, workout }) =>
    workout.kind !== 'goal-event' &&
    workout.kind !== 'strength' &&
    workout.sport === sport &&
    workout.date > today &&
    (first || stepsOf(workout).some((step) => step.targets[target] !== null))
      ? [key]
      : []
  )
}

/** An Activity as it is recorded, with what measuring found in it and the Workout it carried out. */
export interface RecordedMeasures {
  readonly id: string
  readonly sport: string
  readonly startedAt: Date
  readonly best20MinutePower?: number | null
  readonly paceByHeartRate?: MeasuredActivity['paceByHeartRate'] | undefined
  readonly workoutId?: string | null
  readonly comparison?: Comparison | null
}

// A run's test is three 10-minute parts and a ride's one of 20, so the last 20 minutes of work are what count.
const MEASURED_SECONDS = 20 * 60

/** The average speed and heart rate over the last 20 minutes of a completed Threshold Test's work; null for one cut short. */
export const thresholdTestOf = (
  comparison: Comparison | null | undefined
): NonNullable<MeasuredActivity['thresholdTest']> | null => {
  if (comparison?.completion !== 'completed') return null
  const parts: StepComparison[] = []
  let planned = 0
  for (const step of (comparison.steps ?? []).toReversed()) {
    if (planned >= MEASURED_SECONDS) break
    if (step.kind !== 'work') continue
    parts.push(step)
    planned += step.time?.planned ?? 0
  }
  const seconds = parts.reduce((sum, { time }) => sum + (time?.done ?? 0), 0)
  const all = <T>(read: (step: StepComparison) => T | null | undefined) => {
    const values = parts.map(read)
    return parts.length > 0 && values.every((each) => each != null)
      ? (values as T[])
      : null
  }
  const meters = all(({ distanceMeters }) => distanceMeters)
  const beats = all(({ averageHeartRate, time }) =>
    averageHeartRate == null || time === null
      ? null
      : averageHeartRate * time.done
  )
  const total = (values: number[] | null) =>
    values === null || seconds === 0
      ? null
      : values.reduce((sum, each) => sum + each, 0) / seconds
  const heartRate = total(beats)
  return {
    metersPerSecond: total(meters),
    heartRate: heartRate === null ? null : Math.round(heartRate),
  }
}

/** The day an Activity counts on: where the Athlete is, or with no time zone, its UTC date. */
const dayWhere = (at: Date, timeZone: string | null): Day =>
  dayIn(at, recordedZone(timeZone))

/**
 * The engine's input: the Thresholds and the runs and rides of the six weeks
 * up to today, each on the day it started where the Athlete is, so two on one
 * of their days count as one day. Read a day either side of the window, since
 * which Activities fall in it depends on the time zone.
 */
export const thresholdsInputFrom = (
  today: Day,
  thresholds: MirroredThresholds,
  activities: readonly RecordedMeasures[],
  timeZone: string | null,
  /** The IDs of the Threshold Tests the Athlete was planned in these weeks. */
  tests: ReadonlySet<string> = new Set()
): ThresholdsInput => ({
  today,
  thresholds: engineThresholdsOf(thresholds, timeZone),
  activities: activities.flatMap(({ id, sport, startedAt, ...measures }) => {
    const on = dayWhere(startedAt, timeZone)
    return (sport === 'running' || sport === 'cycling') &&
      on <= today &&
      on > daysBefore(today, THRESHOLD_WINDOW_DAYS)
      ? [
          {
            id,
            on,
            sport,
            best20MinutePower: measures.best20MinutePower ?? null,
            paceByHeartRate: measures.paceByHeartRate ?? null,
            ...(measures.workoutId != null && tests.has(measures.workoutId)
              ? { thresholdTest: thresholdTestOf(measures.comparison) }
              : {}),
          },
        ]
      : []
  }),
})

/** The Thresholds and Zones, field by field, with the day each was last set at the Provider, where the Athlete is. */
export const engineThresholdsOf = (
  thresholds: MirroredThresholds,
  timeZone: string | null
): ThresholdsInput['thresholds'] =>
  thresholds.sports.map((each) => ({
    sport: each.sport,
    thresholdPace: each.thresholdPace,
    thresholdPower: each.thresholdPower,
    thresholdHeartRate: each.thresholdHeartRate,
    paceZones: each.paceZones.map(({ name, upTo }) => ({ name, upTo })),
    powerZones: each.powerZones.map(({ name, upTo }) => ({ name, upTo })),
    heartRateZones: each.heartRateZones.map(({ name, upTo }) => ({
      name,
      upTo,
    })),
    setOn: each.setAt === null ? null : dayWhere(each.setAt, timeZone),
  }))
