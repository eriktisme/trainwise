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
  /** How many days a Draft after the first waits for that answer, counted from its first day; none when left out. */
  readonly draftWaitsDays?: number
  /** A 10 km A race they enter on the Monday of one Week for the Sunday of another, both counted from the season's first, so the season has a Draft to wait. */
  readonly entersRace?: { readonly inWeek: number; readonly forWeek: number }
}

export const POLICIES = {
  'approve-all': { name: 'approve-all', answer: () => 'approve' },
  // Entered in week 7, approved in week 11, raced in week 12: every rule can break here, and three loading Weeks lived meanwhile are not those the Draft planned.
  'approve-late': {
    name: 'approve-late',
    answer: () => 'approve',
    draftWaitsDays: 28,
    entersRace: { inWeek: 7, forWeek: 12 },
  },
  'decline-all': { name: 'decline-all', answer: () => 'decline' },
} as const satisfies Readonly<Record<string, Policy>>

export type PolicyName = keyof typeof POLICIES
