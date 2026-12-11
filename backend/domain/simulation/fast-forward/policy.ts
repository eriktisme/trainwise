import type {
  Proposal,
  SeasonPlanVersion,
  ThresholdProposal,
} from '@/domain/contexts/planning'

import type { ProposalFor } from './observations'

/** What waits for the athlete's answer. */
export type Offer =
  | {
      readonly kind: 'proposal'
      readonly for: ProposalFor
      readonly proposal: Proposal
    }
  | { readonly kind: 'draft'; readonly version: SeasonPlanVersion }
  | { readonly kind: 'threshold'; readonly proposal: ThresholdProposal }

/** How the Synthetic Athlete answers what TrainWise offers; their first Season Plan is always approved, as setting up does. */
export interface Policy {
  readonly name: string
  readonly answer: (offer: Offer) => 'approve' | 'decline'
}

export const POLICIES = {
  'approve-all': { name: 'approve-all', answer: () => 'approve' },
  'decline-all': { name: 'decline-all', answer: () => 'decline' },
} as const satisfies Readonly<Record<string, Policy>>

export type PolicyName = keyof typeof POLICIES
