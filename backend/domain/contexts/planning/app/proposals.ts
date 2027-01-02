import {
  addDays,
  buildBackGradually,
  checkChange,
  ENGINE_VERSION,
  isThresholdTest,
  type PlanInput,
  planSeason,
  type Reason,
  type SeasonPlan,
  type Violation,
} from '@/domain/engine'

import {
  applyChanges,
  type Changed,
  daysOutOf,
  hoursRaised,
  inputUnder,
  withDaysOut,
  redraftIdOf,
  tooLarge,
  keyedChangesOf,
  MOST_WAITING,
  type Proposal,
  splitIdOf,
  type Today,
  type UnfitChange,
  versionIdOf,
  type WorkoutChange,
} from '../domain/proposal'
import {
  ACCEPTED,
  inputsMoved,
  keptFrom,
  redraftFirstDay,
  refused,
  type SeasonPlanAnswer,
  whyNotApprovable,
} from '../domain/season-plan'
import { type KeyedWorkout, keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { inputAt, nothingNewSinceDecline } from './season-plans'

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

/** The Athlete's today, and whether something today is done, which no change may reach past. */
export const todayOf = async (ports: ProposalPorts): Promise<Today> => ({
  date: await ports.today(),
  done: await ports.todayDone(),
})

/**
 * The changes with the Workouts of later Weeks trimmed, when they only take
 * load away, so the plan never ramps faster than the load limit from the
 * lower base, and with every run held to 10% over the longest before it,
 * the change's own included, so an offer that eases training is never lost
 * to a run a minute too long. Every drafter gets it, since every Proposal
 * is drafted here.
 */
export const withBuildBack = (
  input: PlanInput,
  plan: SeasonPlan,
  changes: readonly WorkoutChange[],
  today: Today
): { changes: readonly WorkoutChange[]; changed: Changed } | UnfitChange => {
  const changed = applyChanges(plan, changes, today)
  if (typeof changed === 'string') return changed
  const keyed = keyedWorkoutsOf(changed.plan)
  const ownKeys = new Set(changed.keys)
  const own = keyed.filter(({ key }) => ownKeys.has(key))
  const trims = buildBackGradually(
    input,
    plan,
    changed.plan,
    new Set(own.map(({ workout }) => workout))
  )
  if (trims.length === 0) return { changes, changed }
  const keyOf = new Map(keyed.map(({ key, workout }) => [workout, key]))
  const trimmedTo = new Map(
    trims.map(({ from, to }) => [keyOf.get(from) ?? null, to])
  )
  const all = [
    ...changes.map((change, i) => ({
      ...change,
      after: trimmedTo.get(changed.keys[i] ?? null) ?? change.after,
    })),
    // The rest keep the key they had, since the change left them alone.
    ...[...trimmedTo].flatMap(([before, after]) =>
      ownKeys.has(before) ? [] : [{ before, after }]
    ),
  ]
  const trimmed = applyChanges(plan, all, today)
  return typeof trimmed === 'string'
    ? trimmed
    : { changes: all, changed: trimmed }
}

/**
 * Drafts a Proposal against the current Season Plan, once the Training
 * Engine finds that its changes break no rule the plan kept, under the
 * Athlete's inputs as they are now, such as an Interruption reported since
 * that Version was approved, with the hours a Proposal for more Availability
 * raises them to. One it rejects is never stored, so it is never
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
  const today = await todayOf(ports)
  const unfit = applyChanges(current.plan, changes, today)
  if (typeof unfit === 'string') return { status: 'not drafted', reason: unfit }
  const now = await inputAt(ports, current.input.startsOn)
  const input = now === null ? null : inputUnder(now, { id, reasons })
  if (input === null)
    return { status: 'not drafted', reason: 'no availability' }
  const made = withBuildBack(input, current.plan, changes, today)
  if (typeof made === 'string') return { status: 'not drafted', reason: made }
  if (tooLarge(made.changes, reasons))
    return { status: 'not drafted', reason: 'too large' }
  const violations = checkChange(input, current.plan, made.changed.plan)
  if (violations.length > 0) return { status: 'rejected', violations }
  await proposals.add({
    id,
    draftedAgainstId: current.id,
    engineVersion: ENGINE_VERSION,
    input,
    changes: made.changes,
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

// The day before `date`, so a change may reach `date` itself.
const dayBefore = (date: string): string => addDays(date, -1)

const isRunOrRide = ({ workout }: KeyedWorkout): boolean =>
  workout.kind !== 'goal-event' &&
  workout.kind !== 'strength' &&
  (workout.sport === 'running' || workout.sport === 'cycling')

// A Check-in is asked only on a day with one of these, so the app's Check-in flow asks for one.
const isHardOrLong = ({ workout }: KeyedWorkout): boolean =>
  workout.kind === 'hard' || workout.kind === 'long'

/** What asking for a run or ride today came to; only 'planned' leaves one there. */
export type TestWorkoutToday =
  | 'planned'
  | 'no season plan'
  | 'draft waiting'
  | 'no run or ride'
  | 'today outside the plan'

/**
 * Moves the next run or ride to today and approves the Version that makes,
 * so the app's flow for the question after an Activity has a session planned
 * today, whatever the day; with `hardOrLong`, the next hard or long one, so
 * the Check-in flow has a day TrainWise may ask on, and a Threshold Test
 * already planned before those, so a flow can do one. It skips the rules and
 * the begun day every Proposal keeps, which is why only the local API runs it. Sent again, or on
 * a day that already has one, it changes nothing; with a Draft waiting, it
 * refuses rather than push the Draft aside.
 */
export const planTestWorkoutToday = async (
  ports: ProposalPorts,
  id: string,
  hardOrLong = false
): Promise<TestWorkoutToday> => {
  const { seasonPlans } = ports
  await seasonPlans.lock()
  const versionId = versionIdOf(id)
  if ((await seasonPlans.find(versionId)) !== null) return 'planned'
  const current = await seasonPlans.current()
  if (current === null) return 'no season plan'
  const today = await ports.today()
  const keyed = keyedWorkoutsOf(current.plan).filter(
    (each) => isRunOrRide(each) && (!hardOrLong || isHardOrLong(each))
  )
  if (keyed.some(({ workout }) => workout.date === today)) return 'planned'
  // A Version on top would push a waiting Draft aside unseen, so the Athlete answers it first.
  if ((await seasonPlans.newest())?.id !== current.id) return 'draft waiting'
  const ahead = keyed.filter(({ workout }) => workout.date > today)
  const next =
    (hardOrLong
      ? ahead.find(({ workout }) => isThresholdTest(workout))
      : undefined) ?? ahead[0]
  if (next === undefined) return 'no run or ride'
  const changed = applyChanges(
    current.plan,
    [{ before: next.key, after: { ...next.workout, date: today } }],
    { date: dayBefore(today), done: false }
  )
  // Moving it skips the begun day, so the one rule left to break is today falling outside the plan's days.
  if (typeof changed === 'string') return 'today outside the plan'
  await seasonPlans.add({
    id: versionId,
    basedOnId: current.id,
    engineVersion: current.engineVersion,
    input: current.input,
    plan: changed.plan,
    ...keptFrom(current),
  })
  await seasonPlans.approve(versionId)
  return 'planned'
}

/** What asking for a race today came to; only 'planned' leaves one there. */
export type TestRaceToday =
  | 'planned'
  | Exclude<TestWorkoutToday, 'no run or ride'>

/**
 * Puts the Goal Event's race on today and approves the Version that makes,
 * so the app's flow for a race recap has a race to sync, whatever the day.
 * Like planTestWorkoutToday it skips the rules, which is why only the local
 * API runs it. Sent again, it changes nothing; with a Draft waiting, it
 * refuses rather than push the Draft aside.
 */
export const planTestRaceToday = async (
  ports: ProposalPorts,
  id: string,
  goalEvent: { readonly id: string; readonly sport: 'running' | 'cycling' }
): Promise<TestRaceToday> => {
  const { seasonPlans } = ports
  await seasonPlans.lock()
  const versionId = versionIdOf(id)
  if ((await seasonPlans.find(versionId)) !== null) return 'planned'
  const current = await seasonPlans.current()
  if (current === null) return 'no season plan'
  if ((await seasonPlans.newest())?.id !== current.id) return 'draft waiting'
  const today = await ports.today()
  const changed = applyChanges(
    current.plan,
    [
      {
        before: null,
        after: {
          kind: 'goal-event',
          date: today,
          sport: goalEvent.sport,
          goalEventId: goalEvent.id,
          reasons: [],
        },
      },
    ],
    { date: dayBefore(today), done: false }
  )
  if (typeof changed === 'string') return 'today outside the plan'
  await seasonPlans.add({
    id: versionId,
    basedOnId: current.id,
    engineVersion: current.engineVersion,
    input: current.input,
    plan: changed.plan,
    ...keptFrom(current),
  })
  await seasonPlans.approve(versionId)
  return 'planned'
}

/**
 * Makes the next Version from the one the Proposal was drafted against, with
 * exactly its changes, and approves it. A Proposal drafted against a Version
 * that is no longer current, one for a day that has begun, or one that
 * breaks a rule under the inputs as they are now is refused, never applied.
 * A change to the inputs that the plan does not hold yet, such as one in a
 * Draft that approving pushes aside, is drafted again on top of it. One
 * for more Availability raises the Athlete's hours too, so the whole plan
 * is drafted again on top of it, planning the rest of the season for them.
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
  if (proposal.answer === 'withdrawn') return refused('proposal moved on')
  const current = await seasonPlans.current()
  if (current === null || current.id !== proposal.draftedAgainstId)
    return refused('proposal moved on')
  const changed = applyChanges(
    current.plan,
    proposal.changes,
    await todayOf(ports)
  )
  if (changed === 'day begun') return refused('proposal too late')
  if (typeof changed === 'string')
    throw new Error(`A stored Proposal no longer fits its Version: ${changed}.`)
  const inputs = await inputAt(ports, current.input.startsOn)
  const input = inputs === null ? null : inputUnder(inputs, proposal)
  if (
    input === null ||
    checkChange(input, current.plan, changed.plan).length > 0
  )
    return refused('proposal moved on')
  const newest = await seasonPlans.newest()
  const versionId = versionIdOf(id)
  // Holds the days it takes out of time off, which its changes already plan, so they alone draft nothing.
  const made = withDaysOut(current.input, proposal)
  await seasonPlans.add({
    id: versionId,
    basedOnId: current.id,
    engineVersion: current.engineVersion,
    input: made,
    plan: changed.plan,
    ...keptFrom(current),
  })
  // Answered, with all it changes, before its Version becomes current, since approving offers unanswered pain again under the inputs as they are then.
  await proposals.answer(id, 'approved', versionId)
  const raised = hoursRaised(proposal.reasons)
  if (raised !== null) await ports.setHoursPerWeek(raised.to)
  for (const { interruption, day } of daysOutOf(proposal.reasons))
    await ports.takeDayOutOfInterruption({
      id: interruption,
      day,
      splitId: splitIdOf(id, interruption),
    })
  await seasonPlans.approve(versionId)
  // Approving makes a waiting Draft stale, and the change it held may have no redraft still to come.
  const draftWaited =
    newest !== null &&
    newest.id !== current.id &&
    whyNotApprovable(newest, current.id, newest.id) === null
  if (!draftWaited && !inputsMoved({ ...current, input: made }, input))
    return ACCEPTED
  // A declined Draft waited for nothing, and its changes come back only with one of the Athlete's own.
  if (await nothingNewSinceDecline(ports)) return ACCEPTED
  const fresh = await inputAt(
    ports,
    redraftFirstDay(newest, now(), await ports.today())
  )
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
  const today = await todayOf(ports)
  const now = await inputAt(ports, current.input.startsOn)
  if (now === null) return []
  return waiting
    .flatMap((proposal) => {
      const changed = applyChanges(current.plan, proposal.changes, today)
      const input = inputUnder(now, proposal)
      return typeof changed === 'string' ||
        input === null ||
        checkChange(input, current.plan, changed.plan).length > 0
        ? []
        : [{ proposal, changes: keyedChangesOf(changed, proposal.changes) }]
    })
    .slice(0, MOST_WAITING)
}
