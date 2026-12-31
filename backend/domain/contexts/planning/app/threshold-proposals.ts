import { likelyThresholds, type ThresholdsInput } from '@/domain/engine'

import { ACCEPTED, refused, type SeasonPlanAnswer } from '../domain/season-plan'
import {
  isAnswered,
  type ThresholdAnswer,
  type ThresholdProposal,
  workoutsSetBy,
} from '../domain/threshold-proposal'
import type { ThresholdProposalPorts } from './ports'

interface Waiting {
  readonly proposals: readonly ThresholdProposal[]
  readonly input: ThresholdsInput | null
}

// Turned off, new evidence offers nothing, so it sees only the Activities from before, and what they offered stays.
const waiting = async (ports: ThresholdProposalPorts): Promise<Waiting> => {
  const today = await ports.today()
  const offSince = await ports.proposalsOffSince()
  const all = await ports.inputFor(today)
  const input =
    all === null || offSince === null
      ? all
      : { ...all, activities: all.activities.filter(({ on }) => on < offSince) }
  if (input === null) return { proposals: [], input }
  const answers = await ports.answers.all()
  const plan = await ports.currentPlan()
  const proposals = likelyThresholds(input)
    .filter((likely) => !isAnswered(likely, answers))
    .map((likely) => ({
      ...likely,
      id: ports.idOf(likely),
      workoutKeys:
        plan === null
          ? []
          : workoutsSetBy(
              plan,
              likely.sport,
              likely.measure,
              today,
              likely.current === null
            ),
    }))
  return { proposals, input }
}

/**
 * The Threshold Proposals the Athlete may answer: each moved Threshold not
 * answered since its newest evidence. While they turned off preparing
 * Proposals, new evidence offers none, but one its evidence from before
 * already offered stays, as a waiting Missed Workout Proposal does.
 */
export const thresholdProposals = async (
  ports: ThresholdProposalPorts
): Promise<readonly ThresholdProposal[]> => (await waiting(ports)).proposals

/*
 * Records the Athlete's answer and changes no Threshold: TrainWise only
 * follows the Provider's, so approving tells the Athlete to change it there.
 */
export const answerThresholdProposal = async (
  ports: ThresholdProposalPorts,
  id: string,
  answer: ThresholdAnswer['answer']
): Promise<SeasonPlanAnswer> => {
  const answered = (await ports.answers.all()).find(
    ({ proposalId }) => proposalId === id
  )
  if (answered !== undefined)
    return answered.answer === answer
      ? ACCEPTED
      : refused(
          answered.answer === 'approved'
            ? 'threshold proposal approved'
            : 'threshold proposal declined'
        )
  const { proposals, input } = await waiting(ports)
  const proposal = proposals.find((each) => each.id === id)
  if (proposal === undefined || input === null)
    return refused('threshold proposal not found')
  await ports.answers.add(proposal, answer, input)
  return ACCEPTED
}
