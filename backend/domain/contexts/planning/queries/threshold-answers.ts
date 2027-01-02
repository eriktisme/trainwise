import { and, eq, gte } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'
import type { EnduranceSport, ThresholdMeasure } from '@/domain/engine'

import { thresholdProposalAnswers } from '../adapters/tables'

/** A Threshold Proposal the Athlete approved: the Threshold it moved, from what to what, and when they approved it. */
export interface ApprovedThreshold {
  readonly proposalId: string
  readonly sport: EnduranceSport
  readonly measure: ThresholdMeasure
  readonly from: number
  readonly to: number
  readonly approvedAt: Date
}

/** The Threshold Proposals the Athlete approved at or after `since`, without a first Threshold's. */
export const thresholdsApprovedSince = async (
  { tx, athleteId }: AthleteScope,
  since: Date
): Promise<ApprovedThreshold[]> =>
  (
    await tx
      .select()
      .from(thresholdProposalAnswers)
      .where(
        and(
          eq(thresholdProposalAnswers.athleteId, athleteId),
          eq(thresholdProposalAnswers.answer, 'approved'),
          gte(thresholdProposalAnswers.answeredAt, since)
        )
      )
  ).flatMap(({ current, ...row }) =>
    // A first Threshold moved from nothing.
    current === null
      ? []
      : [
          {
            proposalId: row.proposalId,
            // Only a run's pace and a ride's power are ever proposed.
            sport: row.sport as EnduranceSport,
            measure: row.measure as ThresholdMeasure,
            from: current,
            to: row.proposed,
            approvedAt: row.answeredAt,
          },
        ]
  )
