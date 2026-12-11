import { v5 as uuidv5 } from 'uuid'

import type { MirroredThresholds } from '@/domain/contexts/athletes'

import {
  AGREEING_DAYS,
  type Day,
  type EnduranceWorkout,
  type LikelyThreshold,
  type SeasonPlan,
  type Step,
  type ThresholdMeasure,
  type ThresholdsInput,
} from '@/domain/engine'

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

/** Whether an earlier answer covers it: TrainWise asks again only once as many days after that answer's evidence show the move as it took to propose it. */
export const isAnswered = (
  likely: LikelyThreshold,
  answers: readonly ThresholdAnswer[]
): boolean =>
  answers.some(
    (answer) =>
      answer.sport === likely.sport &&
      answer.measure === likely.measure &&
      likely.evidence.filter(({ on }) => on > answer.evidenceThrough).length <
        AGREEING_DAYS
  )

const stepsOf = ({ warmUp, main, coolDown }: EnduranceWorkout): Step[] => [
  ...(warmUp === null ? [] : [warmUp]),
  ...('repeats' in main
    ? [main.work, ...(main.recovery === null ? [] : [main.recovery])]
    : [main]),
  ...(coolDown === null ? [] : [coolDown]),
]

/** The keys of the plan's Workouts after today in the Sport whose targets are set from the Threshold. */
export const workoutsSetBy = (
  plan: SeasonPlan,
  sport: LikelyThreshold['sport'],
  measure: ThresholdMeasure,
  today: Day
): string[] =>
  keyedWorkoutsOf(plan).flatMap(({ key, workout }) =>
    workout.kind !== 'goal-event' &&
    workout.kind !== 'strength' &&
    workout.sport === sport &&
    workout.date > today &&
    stepsOf(workout).some((step) => step.targets[measure] !== null)
      ? [key]
      : []
  )

/** The Thresholds and Zones, field by field, with the day each was last set at the Provider. */
export const engineThresholdsOf = (
  thresholds: MirroredThresholds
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
    setOn: each.setAt === null ? null : each.setAt.toISOString().slice(0, 10),
  }))
