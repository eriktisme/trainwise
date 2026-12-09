import {
  checkChange,
  ENGINE_VERSION,
  planSeason,
  type Reason,
  type Violation,
} from '@/domain/engine'

import {
  applyChanges,
  redraftIdOf,
  tooLarge,
  keyedChangesOf,
  MOST_WAITING,
  type Proposal,
  type UnfitChange,
  versionIdOf,
  type WorkoutChange,
} from '../domain/proposal'
import {
  ACCEPTED,
  redraftFirstDay,
  refused,
  type SeasonPlanAnswer,
  whyNotApprovable,
  wouldRepeat,
} from '../domain/season-plan'
import { type KeyedWorkout, keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { inputAt } from './season-plans'

/** What drafting a Proposal came to: offered, or never offered and why. */
export type ProposalDrafted =
  | { readonly status: 'drafted' }
  | { readonly status: 'rejected'; readonly violations: readonly Violation[] }
  | {
      readonly status: 'not drafted'
      readonly reason:
        | UnfitChange
        | 'no season plan'
        | 'no availability'
        | 'too large'
    }

const DRAFTED: ProposalDrafted = { status: 'drafted' }

/**
 * Drafts a Proposal against the current Season Plan, once the Training
 * Engine finds that its changes break no rule the plan kept, under the
 * Athlete's inputs as they are now, such as an Interruption reported since
 * that Version was approved. One it rejects is never stored, so it is never
 * offered, and nor is one larger than an Update may carry to the phone.
 */
export const draftProposal = async (
  ports: ProposalPorts,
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
  const { seasonPlans, proposals } = ports
  await seasonPlans.lock()
  // The drafter names the ID, so drafting the same Proposal again finds it.
  if ((await proposals.find(id)) !== null) return DRAFTED
  if (tooLarge(changes, reasons))
    return { status: 'not drafted', reason: 'too large' }
  const current = await seasonPlans.current()
  if (current === null)
    return { status: 'not drafted', reason: 'no season plan' }
  const changed = applyChanges(current.plan, changes, await ports.today())
  if (typeof changed === 'string')
    return { status: 'not drafted', reason: changed }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return { status: 'not drafted', reason: 'no availability' }
  const violations = checkChange(input, current.plan, changed.plan)
  if (violations.length > 0) return { status: 'rejected', violations }
  await proposals.add({
    id,
    draftedAgainstId: current.id,
    engineVersion: ENGINE_VERSION,
    input,
    changes,
    reasons,
  })
  return DRAFTED
}

/**
 * Drafts a Proposal that shortens the next easy run or ride after today by
 * 10 minutes, with no reasons of its own, as a drafter would; one the engine
 * refuses moves on to the next. Only the local API runs it, so the app's
 * end-to-end flows can walk a Proposal.
 */
export const draftTestProposal = async (
  ports: ProposalPorts,
  id: string
): Promise<
  | ProposalDrafted
  | { readonly status: 'not drafted'; readonly reason: 'no easy workout' }
> => {
  const { seasonPlans, proposals } = ports
  await seasonPlans.lock()
  // Sent again, it finds what its first send drafted, whatever the plan is now.
  if ((await proposals.find(id)) !== null) return DRAFTED
  const current = await seasonPlans.current()
  if (current === null)
    return { status: 'not drafted', reason: 'no season plan' }
  const today = await ports.today()
  for (const { key, workout } of keyedWorkoutsOf(current.plan)) {
    if (workout.kind !== 'easy' || workout.date <= today) continue
    const { main } = workout
    if (!('kind' in main) || main.minutes < 30) continue
    const minutes = workout.minutes - 10
    const after = {
      ...workout,
      minutes,
      trainingLoad: Math.round(
        (workout.trainingLoad * minutes) / workout.minutes
      ),
      main: { ...main, minutes: main.minutes - 10 },
    }
    const drafted = await draftProposal(ports, {
      id,
      changes: [{ before: key, after }],
      reasons: [],
    })
    if (drafted.status === 'drafted') return drafted
  }
  return { status: 'not drafted', reason: 'no easy workout' }
}

/**
 * Makes the next Version from the one the Proposal was drafted against, with
 * exactly its changes, and approves it. A Proposal drafted against a Version
 * that is no longer current, one for a day that has begun, or one that
 * breaks a rule under the inputs as they are now is refused, never applied.
 * A change to the inputs that the plan does not hold yet, such as one in a
 * Draft that approving pushes aside, is drafted again on top of it.
 */
export const approveProposal = async (
  ports: ProposalPorts,
  id: string
): Promise<SeasonPlanAnswer> => {
  const { seasonPlans, proposals, now } = ports
  await seasonPlans.lock()
  const proposal = await proposals.find(id)
  if (proposal === null) return refused('proposal not found')
  // Approving it again, as a repeated Command does, changes nothing.
  if (proposal.answer === 'approved') return ACCEPTED
  if (proposal.answer === 'declined') return refused('proposal declined')
  const current = await seasonPlans.current()
  if (current === null || current.id !== proposal.draftedAgainstId)
    return refused('proposal moved on')
  const changed = applyChanges(
    current.plan,
    proposal.changes,
    await ports.today()
  )
  if (changed === 'day begun') return refused('proposal too late')
  if (typeof changed === 'string')
    throw new Error(`A stored Proposal no longer fits its Version: ${changed}.`)
  const input = await inputAt(ports, current.input.startsOn)
  if (
    input === null ||
    checkChange(input, current.plan, changed.plan).length > 0
  )
    return refused('proposal moved on')
  const newest = await seasonPlans.newest()
  const versionId = versionIdOf(id)
  await seasonPlans.add({
    id: versionId,
    basedOnId: current.id,
    engineVersion: current.engineVersion,
    input: current.input,
    plan: changed.plan,
  })
  await seasonPlans.approve(versionId)
  await proposals.answer(id, 'approved', versionId)
  // Approving makes a waiting Draft stale, and a redraft would find this Version drafted since the change.
  const draftWaited =
    newest !== null &&
    newest.id !== current.id &&
    whyNotApprovable(newest, current.id, newest.id) === null
  const inputsMoved = !wouldRepeat(current, current.engineVersion, input)
  if (!draftWaited && !inputsMoved) return ACCEPTED
  const fresh = await inputAt(ports, redraftFirstDay(newest, now()))
  if (fresh === null) return ACCEPTED
  const plan = planSeason(fresh)
  await seasonPlans.add({
    id: redraftIdOf(id),
    basedOnId: versionId,
    engineVersion: plan.engineVersion,
    input: fresh,
    plan,
  })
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

/** A Proposal waiting for the Athlete, with the key each changed Workout has before and the Workout it will be after. */
export interface WaitingProposal {
  readonly proposal: Proposal
  readonly changes: readonly {
    readonly before: string | null
    readonly after: KeyedWorkout | null
  }[]
}

/**
 * The Proposals the Athlete may still approve, oldest first, as many as an
 * Update carries: drafted against the current Season Plan, not yet answered,
 * on days not yet begun, and breaking no rule under the inputs as they are
 * now. Any other would only be refused, so it is left out.
 */
export const waitingProposals = async (
  ports: ProposalPorts
): Promise<WaitingProposal[]> => {
  const current = await ports.seasonPlans.current()
  if (current === null) return []
  const waiting = await ports.proposals.waiting(current.id)
  if (waiting.length === 0) return []
  const today = await ports.today()
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null) return []
  return waiting
    .flatMap((proposal) => {
      const changed = applyChanges(current.plan, proposal.changes, today)
      return typeof changed === 'string' ||
        checkChange(input, current.plan, changed.plan).length > 0
        ? []
        : [{ proposal, changes: keyedChangesOf(changed, proposal.changes) }]
    })
    .slice(0, MOST_WAITING)
}
