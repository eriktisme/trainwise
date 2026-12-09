import { v5 as uuidv5 } from 'uuid'

import type {
  Day,
  EnduranceWorkout,
  LikelyThreshold,
  SeasonPlan,
  Step,
  ThresholdMeasure,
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

/** Its ID, made from what it proposes and the Activities that show it, so newer evidence is a new Threshold Proposal. */
export const thresholdProposalIdOf = (
  athleteId: string,
  likely: LikelyThreshold
): string =>
  uuidv5(
    `trainwise:${athleteId}:threshold:${likely.sport}:${likely.measure}:${likely.likely}:${likely.evidence.map(({ activityId }) => activityId).join(',')}`,
    THRESHOLD_PROPOSAL_NAMESPACE
  )

/** The day of its newest evidence. */
export const evidenceThroughOf = (likely: LikelyThreshold): Day =>
  likely.evidence[0]?.on ?? ''

/** Whether an earlier answer covers it: TrainWise asks again only once an Activity after that answer's evidence shows it. */
export const isAnswered = (
  likely: LikelyThreshold,
  answers: readonly ThresholdAnswer[]
): boolean =>
  answers.some(
    (answer) =>
      answer.sport === likely.sport &&
      answer.measure === likely.measure &&
      answer.evidenceThrough >= evidenceThroughOf(likely)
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
