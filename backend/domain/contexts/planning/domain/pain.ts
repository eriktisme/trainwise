import { v5 as uuidv5 } from 'uuid'

/** Where it hurts, from a closed list: TrainWise asks where, never what it is. */
export const PAIN_AREAS = [
  'foot-ankle',
  'shin-calf',
  'knee',
  'thigh',
  'hip',
  'back',
  'upper-body',
  'chest',
] as const

export type PainArea = (typeof PAIN_AREAS)[number]

export const PAIN_SEVERITIES = ['mild', 'moderate', 'severe'] as const

export type PainSeverity = (typeof PAIN_SEVERITIES)[number]

/** What the Athlete said hurts, in closed choices and no words of their own, since it is health data. */
export interface PainReport {
  readonly id: string
  /** The Athlete's own day they reported it, as YYYY-MM-DD. */
  readonly reportedOn: string
  readonly area: PainArea
  readonly severity: PainSeverity
  readonly changesMovement: boolean
}

// Fixed, so reporting the same pain again always names the same Proposal.
const PROPOSAL_NAMESPACE = 'de6d9aed-5b72-4e65-983e-fc3a51ed65a6'

/** The ID of the Proposal that eases the days of a Pain Report, or of the one offering it again against a later Version. */
export const proposalIdOf = (painId: string, againstId?: string): string =>
  uuidv5(
    againstId === undefined ? painId : `${painId}:${againstId}`,
    PROPOSAL_NAMESPACE
  )
