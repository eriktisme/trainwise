import { resolveMissed, type Workout } from '@/domain/engine'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import { daysBefore } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { MissedWorkoutPorts } from './ports'
import { draftProposal, type ProposalDrafted } from './proposals'
import { inputAt } from './season-plans'

/** What answering a Week's Missed Workouts came to, and how many waiting Proposals it withdrew. */
export interface MissedWorkoutsAnswered {
  readonly withdrawn: number
  readonly proposal:
    | ProposalDrafted
    | {
        readonly status:
          | 'no season plan'
          | 'nothing missed'
          | 'already offered'
          | 'nothing to change'
      }
}

// The Missed Workouts a Proposal answers, by the reasons it carries for each.
const missedIn = (proposal: Proposal, from: string, until: string): string[] =>
  proposal.reasons.flatMap(({ code, params }) =>
    code === 'missed-workout' &&
    typeof params.workout === 'string' &&
    String(params.date) >= from &&
    String(params.date) <= until
      ? [params.workout]
      : []
  )

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.toSorted().join() === b.toSorted().join()

/**
 * Answers the Missed Workouts of the Week holding `day` together, in one
 * Proposal the Training Engine's Resolutions make, never cramming them into
 * the rest of the Week. A Missed Workout a Proposal the Athlete approved or
 * declined already answers is left alone, and one the current Season Plan
 * no longer holds is for the plan drafted since. A waiting Proposal that no
 * longer answers exactly the Week's open Missed Workouts, such as one with a
 * Workout no longer missed, is withdrawn; one that does is kept, so the same
 * event twice drafts one Proposal. Only a Resolution that changes the plan
 * is a Proposal, so a Week whose Missed Workouts are all skipped has none.
 */
export const answerMissedWorkouts = async (
  ports: MissedWorkoutPorts,
  { id, day }: { readonly id: string; readonly day: string }
): Promise<MissedWorkoutsAnswered> => {
  await ports.seasonPlans.lock()
  const current = await ports.seasonPlans.current()
  if (current === null)
    return { withdrawn: 0, proposal: { status: 'no season plan' } }
  const week = current.plan.phases
    .flatMap((phase) => phase.weeks)
    .find(
      (each) => each.startsOn <= day && day <= daysBefore(each.startsOn, -6)
    )
  const from = week?.startsOn ?? day
  const until = daysBefore(from, -6)
  const byId = new Map<string, { key: string; workout: Workout }>(
    keyedWorkoutsOf(current.plan).map((keyed) => [
      ports.workoutIdOf(keyed.key),
      keyed,
    ])
  )
  const drafted = (await ports.proposals.draftedSince(from)).filter(
    (proposal) => missedIn(proposal, from, until).length > 0
  )
  const answers: readonly (ProposalAnswer | null)[] = ['approved', 'declined']
  const answered = new Set(
    drafted
      .filter(({ answer }) => answers.includes(answer))
      .flatMap((proposal) => missedIn(proposal, from, until))
  )
  const open = (await ports.missedWorkouts(from, until))
    .map(({ workoutId }) => workoutId)
    .filter((workoutId) => !answered.has(workoutId) && byId.has(workoutId))
  const offers = (proposal: Proposal) =>
    proposal.draftedAgainstId === current.id &&
    sameIds(missedIn(proposal, from, until), open)
  const waiting = drafted.filter(({ answer }) => answer === null)
  const stale = waiting.filter(
    (proposal) => open.length === 0 || !offers(proposal)
  )
  for (const proposal of stale)
    await ports.proposals.answer(proposal.id, 'withdrawn', null)
  const withdrawn = stale.length
  if (stale.length < waiting.length)
    return { withdrawn, proposal: { status: 'already offered' } }
  if (open.length === 0)
    return { withdrawn, proposal: { status: 'nothing missed' } }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return {
      withdrawn,
      proposal: { status: 'not drafted', reason: 'no availability' },
    }
  const missed = open.flatMap((workoutId) => byId.get(workoutId) ?? [])
  const resolved = resolveMissed(
    input,
    current.plan,
    missed.map(({ workout }) => workout),
    await ports.today()
  )
  if (resolved.changes.length === 0)
    return { withdrawn, proposal: { status: 'nothing to change' } }
  const keys = new Map(
    [...byId.values()].map(({ key, workout }) => [workout, key])
  )
  const proposal = await draftProposal(ports, {
    id,
    changes: resolved.changes.map(({ from: before, to }) => ({
      before: keys.get(before) ?? null,
      after: to,
    })),
    // Each names its Missed Workout, so a later answer knows which it answered.
    reasons: resolved.resolutions.map(({ missed: workout, reason }) => ({
      ...reason,
      params: {
        ...reason.params,
        workout: ports.workoutIdOf(keys.get(workout) ?? ''),
      },
    })),
  })
  return { withdrawn, proposal }
}
