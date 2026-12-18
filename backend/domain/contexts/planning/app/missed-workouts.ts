import { v5 as uuidv5 } from 'uuid'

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
          | 'skipped'
          | 'not preparing'
      }
}

/** How far back answering after an approval looks, as far as matching marks Workouts missed. */
const OPEN_DAYS = 14

// Fixed, so the same message and Week always name the same Proposal.
const WEEK_NAMESPACE = '3c1f7a2e-8b4d-4e6a-9f05-6d2b8c7e1a94'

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

// Whether every day the Proposal changes is still after today, so approving it would not be refused.
const notBegun = (proposal: Proposal, today: string) =>
  proposal.changes.every(
    ({ before, after }) =>
      (before === null || before.slice(0, 10) > today) &&
      (after === null || after.date > today)
  )

/**
 * Answers the Missed Workouts of the Week holding `day` together, in one
 * Proposal the Training Engine's Resolutions make, never cramming them into
 * the rest of the Week. A Missed Workout a Proposal the Athlete approved or
 * declined already answers, or one already skipped, is left alone, and one
 * the current Season Plan no longer holds is for the plan drafted since. A
 * waiting Proposal drafted against the current Version, on days not yet
 * begun, that answers exactly the Week's open Missed Workouts is kept, so
 * the same event twice drafts one Proposal. Any other waiting one is
 * withdrawn once its replacement is drafted, or when nothing is left to
 * propose, so a rejected redraft never leaves the Week without one. A
 * Proposal always changes the plan, so when every Resolution is a skip,
 * each Missed Workout quietly gets `skipped` instead. With preparing
 * Proposals turned off it drafts nothing and notes no skip, but still
 * withdraws a waiting Proposal that no longer offers, and the Missed
 * Workouts wait in the plan as they are.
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
  const today = await ports.today()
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
    .filter(
      ({ workoutId, reasons }) =>
        reasons.length === 0 &&
        !answered.has(workoutId) &&
        // Missed mobility is not worth a Proposal, so no Resolution answers it.
        byId.get(workoutId)?.workout.kind !== 'mobility' &&
        byId.has(workoutId)
    )
    .map(({ workoutId }) => workoutId)
  const offers = (proposal: Proposal) =>
    proposal.draftedAgainstId === current.id &&
    notBegun(proposal, today) &&
    sameIds(missedIn(proposal, from, until), open)
  const waiting = drafted.filter(({ answer }) => answer === null)
  const stale = waiting.filter(
    (proposal) => proposal.id !== id && (open.length === 0 || !offers(proposal))
  )
  const withdraw = async () => {
    for (const proposal of stale)
      await ports.proposals.answer(proposal.id, 'withdrawn', null)
    return stale.length
  }
  if (open.length > 0 && waiting.some(offers))
    return {
      withdrawn: await withdraw(),
      proposal: { status: 'already offered' },
    }
  if (open.length === 0)
    return {
      withdrawn: await withdraw(),
      proposal: { status: 'nothing missed' },
    }
  // Turned off, it stops drafting, never the withdrawing of what no longer holds.
  if (!(await ports.preparesProposals()))
    return {
      withdrawn: await withdraw(),
      proposal: { status: 'not preparing' },
    }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return {
      withdrawn: 0,
      proposal: { status: 'not drafted', reason: 'no availability' },
    }
  const missed = open.flatMap((workoutId) => byId.get(workoutId) ?? [])
  const resolved = resolveMissed(
    input,
    current.plan,
    missed.map(({ workout }) => workout),
    today
  )
  const keys = new Map(
    [...byId.values()].map(({ key, workout }) => [workout, key])
  )
  const idOf = (workout: Workout) => ports.workoutIdOf(keys.get(workout) ?? '')
  if (resolved.changes.length === 0) {
    for (const { missed: workout, reason: why } of resolved.resolutions)
      await ports.noteMissed(idOf(workout), [
        { code: 'skipped', params: { why: why.params.why ?? 'no-room' } },
      ])
    return { withdrawn: await withdraw(), proposal: { status: 'skipped' } }
  }
  const proposal = await draftProposal(ports, {
    id,
    changes: resolved.changes.map(({ from: before, to }) => ({
      before: keys.get(before) ?? null,
      after: to,
    })),
    // Each names its Missed Workout, so a later answer knows which it answered.
    reasons: resolved.resolutions.map(({ missed: workout, reason: why }) => ({
      ...why,
      params: { ...why.params, workout: idOf(workout) },
    })),
  })
  return {
    withdrawn: proposal.status === 'drafted' ? await withdraw() : 0,
    proposal,
  }
}

/**
 * Answers again every Week with open Missed Workouts from the last two
 * Weeks, as after a Version is approved for any reason: a Proposal waiting
 * against the Version before is no longer offered, so each Week gets one
 * against the new Version, named by `id` and the Week.
 */
export const answerOpenMissedWorkouts = async (
  ports: MissedWorkoutPorts,
  { id }: { readonly id: string }
): Promise<MissedWorkoutsAnswered[]> => {
  const today = await ports.today()
  const missed = await ports.missedWorkouts(daysBefore(today, OPEN_DAYS), today)
  const weeks = new Set(
    missed.map(({ date }) => {
      const at = new Date(`${date}T00:00:00Z`)
      return daysBefore(date, (at.getUTCDay() + 6) % 7)
    })
  )
  const answered: MissedWorkoutsAnswered[] = []
  for (const monday of weeks)
    answered.push(
      await answerMissedWorkouts(ports, {
        id: uuidv5(`${id}:${monday}`, WEEK_NAMESPACE),
        day: monday,
      })
    )
  return answered
}
