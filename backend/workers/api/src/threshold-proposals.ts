import { ThresholdProposal as PhoneProposal } from '@repo/contracts'

import { type ThresholdProposal, workoutIdOf } from '@/domain/contexts/planning'
import { log } from '@/domain/platform/log'

// TrainWise copies every Threshold from Intervals.icu, so that is where the Athlete changes one.
const PROVIDER = 'intervals.icu'

// The most Workout IDs one carries, as the contract allows.
const MOST_WORKOUTS = 500

/** Each Threshold Proposal as the phone keeps it, every Workout named by its ID. */
export const thresholdProposalsForPhone = (
  proposals: readonly ThresholdProposal[],
  athleteId: string
): PhoneProposal[] =>
  proposals.flatMap((proposal) => {
    const parsed = PhoneProposal.safeParse({
      id: proposal.id,
      sport: proposal.sport,
      measure: proposal.measure,
      current: proposal.current,
      proposed: proposal.likely,
      confidence: proposal.confidence,
      evidence: proposal.evidence.map(({ activityId, estimate, test }) => ({
        activityId,
        estimate,
        ...(test === true ? { test } : {}),
      })),
      zones: proposal.zones,
      workoutIds: proposal.workoutKeys
        .slice(0, MOST_WORKOUTS)
        .map((key) => workoutIdOf(athleteId, key)),
      provider: PROVIDER,
    })
    if (parsed.success) return [parsed.data]
    // One the phone could not read would stop every Update it is in, so it is never sent.
    log({
      service: 'api',
      event: 'threshold proposal not sent',
      reason: parsed.error.issues
        .slice(0, 3)
        .map(({ path }) => path.join('.'))
        .join(' '),
    })
    return []
  })
