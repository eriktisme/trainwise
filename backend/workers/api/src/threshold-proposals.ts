import {
  FirstThresholdProposal,
  ThresholdProposal as PhoneProposal,
} from '@repo/contracts'
import type { z } from 'zod'

import { type ThresholdProposal, workoutIdOf } from '@/domain/contexts/planning'
import { log } from '@/domain/platform/log'

// TrainWise copies every Threshold from Intervals.icu, so that is where the Athlete changes one.
const PROVIDER = 'intervals.icu'

// The most Workout IDs one carries, as the contract allows.
const MOST_WORKOUTS = 500

const readable = <T>(
  shape: z.ZodType<T>,
  proposals: readonly ThresholdProposal[],
  athleteId: string
): T[] =>
  proposals.flatMap((proposal) => {
    const parsed = shape.safeParse({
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

/** Each Threshold Proposal as the phone keeps it, every Workout named by its ID, a first Threshold apart from one that moved. */
export const thresholdProposalsForPhone = (
  proposals: readonly ThresholdProposal[],
  athleteId: string
) => ({
  thresholdProposals: readable(
    PhoneProposal,
    proposals.filter(({ current }) => current !== null),
    athleteId
  ),
  firstThresholdProposals: readable(
    FirstThresholdProposal,
    proposals.filter(({ current }) => current === null),
    athleteId
  ),
})
