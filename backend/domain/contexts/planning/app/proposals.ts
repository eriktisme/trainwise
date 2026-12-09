import {
  checkChange,
  ENGINE_VERSION,
  type Reason,
  type Violation,
} from '@/domain/engine'

import {
  applyChanges,
  type UnfitChange,
  versionIdOf,
  type WorkoutChange,
} from '../domain/proposal'
import { ACCEPTED, refused, type SeasonPlanAnswer } from '../domain/season-plan'
import type { ProposalPorts } from './ports'

/** What drafting a Proposal came to: offered, or never offered and why. */
export type ProposalDrafted =
  | { readonly status: 'drafted' }
  | { readonly status: 'rejected'; readonly violations: readonly Violation[] }
  | {
      readonly status: 'not drafted'
      readonly reason: UnfitChange | 'no season plan'
    }

const DRAFTED: ProposalDrafted = { status: 'drafted' }

/**
 * Drafts a Proposal against the current Season Plan, once the Training
 * Engine finds that its changes break no rule the plan kept. One it rejects
 * is never stored, so it is never offered.
 */
export const draftProposal = async (
  { seasonPlans, proposals }: ProposalPorts,
  {
    id,
    changes,
    reasons,
  }: {
    readonly id: string
    readonly changes: readonly WorkoutChange[]
    readonly reasons: readonly Reason[]
  }
): Promise<ProposalDrafted> => {
  await seasonPlans.lock()
  // The drafter names the ID, so drafting the same Proposal again finds it.
  if ((await proposals.find(id)) !== null) return DRAFTED
  const current = await seasonPlans.current()
  if (current === null)
    return { status: 'not drafted', reason: 'no season plan' }
  const changed = applyChanges(current.plan, changes)
  if (typeof changed === 'string')
    return { status: 'not drafted', reason: changed }
  const violations = checkChange(current.input, current.plan, changed)
  if (violations.length > 0) return { status: 'rejected', violations }
  await proposals.add({
    id,
    draftedAgainstId: current.id,
    engineVersion: ENGINE_VERSION,
    input: current.input,
    changes,
    reasons,
  })
  return DRAFTED
}

/**
 * Makes the next Version from the one the Proposal was drafted against, with
 * exactly its changes, and approves it. A Proposal drafted against a Version
 * that is no longer current is refused, never applied.
 */
export const approveProposal = async (
  { seasonPlans, proposals }: ProposalPorts,
  id: string
): Promise<SeasonPlanAnswer> => {
  await seasonPlans.lock()
  const proposal = await proposals.find(id)
  if (proposal === null) return refused('proposal not found')
  // Approving it again, as a repeated Command does, changes nothing.
  if (proposal.answer === 'approved') return ACCEPTED
  if (proposal.answer === 'declined') return refused('proposal declined')
  const current = await seasonPlans.current()
  if (current === null || current.id !== proposal.draftedAgainstId)
    return refused('proposal moved on')
  const changed = applyChanges(current.plan, proposal.changes)
  if (typeof changed === 'string')
    throw new Error(`A stored Proposal no longer fits its Version: ${changed}.`)
  const versionId = versionIdOf(id)
  await seasonPlans.add({
    id: versionId,
    basedOnId: current.id,
    engineVersion: proposal.engineVersion,
    input: proposal.input,
    plan: changed,
  })
  await seasonPlans.approve(versionId)
  await proposals.answer(id, 'approved', versionId)
  return ACCEPTED
}

/** Leaves the Season Plan as it is, and the Proposal is no longer offered. */
export const declineProposal = async (
  { seasonPlans, proposals }: ProposalPorts,
  id: string
): Promise<SeasonPlanAnswer> => {
  await seasonPlans.lock()
  const proposal = await proposals.find(id)
  if (proposal === null) return refused('proposal not found')
  if (proposal.answer === 'approved') return refused('proposal approved')
  if (proposal.answer === null) await proposals.answer(id, 'declined', null)
  return ACCEPTED
}
