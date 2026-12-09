import { easePain, type PainEasing } from '@/domain/engine'

import { type PainReport, proposalIdOf } from '../domain/pain'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { PainPorts } from './ports'
import { draftProposal, type ProposalDrafted } from './proposals'
import { inputAt } from './season-plans'

/** What reporting pain came to: what it limits, and the Proposal easing the coming days, when there is one. */
export interface PainEased {
  /** Null without a Season Plan or Availability to plan from. */
  readonly easing: PainEasing | null
  readonly proposal:
    | ProposalDrafted
    | { readonly status: 'nothing to ease' | 'no season plan' }
}

/**
 * The safety rule for pain, and the one way in for it, whether the Athlete
 * reports it or the Coach hears it: keeps the report, then offers a Proposal
 * that takes out of the coming days what the Training Engine's Restriction
 * does not allow. The engine decides what is safe; nothing here names a
 * diagnosis. Reporting the same pain again keeps one report and one Proposal.
 */
export const reportPain = async (
  ports: PainPorts,
  report: PainReport
): Promise<PainEased> => {
  await ports.seasonPlans.lock()
  if ((await ports.painReports.find(report.id)) === null)
    await ports.painReports.add(report)
  const current = await ports.seasonPlans.current()
  if (current === null)
    return { easing: null, proposal: { status: 'no season plan' } }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return {
      easing: null,
      proposal: { status: 'not drafted', reason: 'no availability' },
    }
  const eased = easePain(input, current.plan, report.id, await ports.today())
  if (eased === null)
    throw new Error('A Pain Report just kept is missing from the input.')
  if (eased.changes.length === 0)
    return { easing: eased.easing, proposal: { status: 'nothing to ease' } }
  const keys = new Map(
    keyedWorkoutsOf(current.plan).map(({ key, workout }) => [workout, key])
  )
  const proposal = await draftProposal(ports, {
    id: proposalIdOf(report.id),
    changes: eased.changes.map(({ before, after }) => ({
      before: keys.get(before) ?? null,
      after,
    })),
    reasons: eased.reasons,
  })
  return { easing: eased.easing, proposal }
}
