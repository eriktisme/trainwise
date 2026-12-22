import {
  addDays,
  type OptionKind,
  optionsMaker,
  type PlanInput,
  type SeasonPlan,
  type Violation,
  type Workout,
  type WorkoutOption,
} from '@/domain/engine'

import { BY_HAND, isByHand, whyPutBack } from '../domain/hand-change'
import {
  ACCEPTED,
  refused,
  type SeasonPlanAnswer,
  type SeasonPlanRefusal,
} from '../domain/season-plan'
import {
  applyChanges,
  inputUnder,
  outOfInterruptions,
  type Today,
  type WorkoutChange,
} from '../domain/proposal'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import {
  approveProposal,
  draftProposal,
  type ProposalDrafted,
  todayOf,
} from './proposals'
import { inputAt } from './season-plans'

/** One Workout Option for a Workout of the current Season Plan, the Workouts it changes named by their keys. */
export interface KeyedOption {
  readonly kind: OptionKind
  /** The Workout as it would be. */
  readonly workout: Workout
  /** For a swap, the key of the Workout it trades days with. */
  readonly swapWith: string | null
  readonly week: WorkoutOption['week']
  /** The rules it would break; empty when it is offered. */
  readonly violations: readonly Violation[]
}

/** The Workout Options for one Workout, by its key. */
export interface OptionsOfWorkout {
  readonly key: string
  readonly options: readonly KeyedOption[]
}

// The Sunday of the Week after the one `today` is in.
export const endOfNextWeek = (today: string): string => {
  const at = Date.parse(`${today}T00:00:00Z`)
  const fromMonday = (new Date(at).getUTCDay() + 6) % 7
  return addDays(today, 13 - fromMonday)
}

// The inputs with `day` taken out of every Interruption covering it, as a Proposal to train on it takes it.
const trainingOn = (input: PlanInput, day: string, proposalId: string) =>
  inputUnder(input, {
    id: proposalId,
    reasons: outOfInterruptions(input, day),
  }) ?? input

/**
 * The Workout Options for every Workout from today, while nothing today is
 * done, to the end of next Week, each checked by the Training Engine under the Athlete's inputs as
 * they are now, as an Update carries them. One that breaks a rule is kept
 * with the rules it breaks, so the app can say why it is left out. With
 * `outOf`, a day the Athlete said they can train on though it is time off,
 * they are checked as if that day were out of it.
 */
export const workoutOptions = async (
  ports: ProposalPorts,
  outOf?: string
): Promise<OptionsOfWorkout[]> => {
  const loaded = await loadedPlan(ports)
  if (loaded === null) return []
  return optionsOfPlan(
    outOf === undefined
      ? loaded
      : { ...loaded, input: trainingOn(loaded.input, outOf, outOf) }
  )
}

/** The current Season Plan with the Athlete's inputs and today as they are now, which the options and Race Weeks both work from. */
export interface LoadedPlan {
  readonly plan: SeasonPlan
  readonly input: PlanInput
  readonly today: Today
}

export const loadedPlan = async (
  ports: ProposalPorts
): Promise<LoadedPlan | null> => {
  const current = await ports.seasonPlans.current()
  if (current === null) return null
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null) return null
  return { plan: current.plan, input, today: await todayOf(ports) }
}

/**
 * The options of every Workout in reach, as the Coach sees them, each inside
 * its Week, or with `byHand`, as the phone applies them: to any day up to the
 * end of next Week, a move onto a day with a Workout being a share. On
 * 2026-12-19 the two-event Synthetic Athlete's 14 Workouts and 354 options
 * by hand took about 38 ms of CPU on a laptop, 54 ms the first time; time a
 * call with `process.cpuUsage` to repeat it.
 */
export const optionsOfPlan = (
  { plan, input, today: { date: today, done } }: LoadedPlan,
  byHand = false
): OptionsOfWorkout[] => {
  const until = endOfNextWeek(today)
  const keyed = keyedWorkoutsOf(plan)
  const keyOf = new Map(keyed.map(({ key, workout }) => [workout, key]))
  const optionsOf = optionsMaker(input, plan, today, byHand ? until : undefined)
  return keyed
    .filter(
      ({ workout }) =>
        (workout.date > today || (workout.date === today && !done)) &&
        workout.date <= until
    )
    .map(({ key, workout }) => ({
      key,
      options: optionsOf(workout).map(
        ({ kind, changes, week, violations }) => ({
          kind,
          workout: changes[0]?.to ?? workout,
          swapWith:
            changes[1] === undefined
              ? null
              : (keyOf.get(changes[1].from) ?? null),
          week,
          violations,
        })
      ),
    }))
    .filter(({ options }) => options.length > 0)
}

/** The Workout Option the Athlete chose, the Workouts named by their IDs. */
export interface ChosenOption {
  /** The Proposal it drafts, made on the phone. */
  readonly proposalId: string
  readonly workoutId: string
  readonly kind: OptionKind
  /** The day the Workout would be on. */
  readonly date: string
  /** For a swap, the Workout it trades days with. */
  readonly swapWith: string | null
  /** Only the Coach sets it, once the Athlete said they can train on `date` though it is time off: the Proposal takes that day out of it too. */
  readonly outOfInterruption?: boolean
  /** Set when the Coach chose it, so the Proposal's reason says so rather than that the Athlete chose. */
  readonly byCoach?: boolean
}

/**
 * Drafts a Proposal from the Workout Option the Athlete chose, once the
 * Training Engine still offers it under their inputs as they are now, so
 * the Proposal changes only that Workout and, for a swap, the one it trades
 * days with. `idOf` gives a Workout's ID from its key.
 */
export const chooseWorkoutOption = async (
  ports: ProposalPorts,
  idOf: (key: string) => string,
  chosen: ChosenOption,
  notOffered: (why: 'rejected' | 'too large') => void = () => {}
): Promise<SeasonPlanAnswer> => {
  await ports.seasonPlans.lock()
  // The Proposal it drafted may since have moved the Workout, so a repeat finds the Proposal first.
  if ((await ports.proposals.find(chosen.proposalId)) !== null) return ACCEPTED
  const current = await ports.seasonPlans.current()
  const keyed = current === null ? [] : keyedWorkoutsOf(current.plan)
  const found = keyed.find(({ key }) => idOf(key) === chosen.workoutId)
  if (current === null || found === undefined)
    return refused('workout not found')
  const today = await ports.today()
  // Today's Workout may move while nothing today is done, which drafting checks.
  if (found.workout.date < today) return refused('proposal too late')
  const now = await inputAt(ports, current.input.startsOn)
  if (now === null) return refused('no availability')
  const out =
    chosen.outOfInterruption === true
      ? outOfInterruptions(now, chosen.date)
      : []
  const input = inputUnder(now, { id: chosen.proposalId, reasons: out }) ?? now
  const keyOf = new Map(keyed.map(({ key, workout }) => [workout, key]))
  const idOfWorkout = (w: Workout) => {
    const key = keyOf.get(w)
    return key === undefined ? null : idOf(key)
  }
  const option = optionsMaker(
    input,
    current.plan,
    today
  )(found.workout).find(
    ({ kind, changes }) =>
      kind === chosen.kind &&
      changes[0]?.to.date === chosen.date &&
      (changes[1] === undefined ? null : idOfWorkout(changes[1].from)) ===
        chosen.swapWith
  )
  if (option === undefined || option.violations.length > 0)
    return refused('option not offered')
  // Its own trims, so the Proposal holds exactly what was offered.
  const drafted = await draftProposal(ports, {
    id: chosen.proposalId,
    changes: [...option.changes, ...option.buildsBack].map(({ from, to }) => ({
      before: keyOf.get(from) ?? null,
      after: to,
    })),
    reasons: [
      ...out,
      chosen.byCoach === true
        ? {
            ...option.reason,
            params: { ...option.reason.params, by: 'coach' },
          }
        : option.reason,
    ],
  })
  if (drafted.status === 'drafted') return ACCEPTED
  if (drafted.status === 'rejected' || drafted.reason === 'too large') {
    // The engine offered it, so drafting should agree; it is a fault to look into.
    notOffered(drafted.status === 'rejected' ? 'rejected' : 'too large')
    return refused('option not offered')
  }
  return refused(REFUSAL_OF[drafted.reason])
}

// What each reason a Proposal was not drafted means to the Athlete who chose an option.
const REFUSAL_OF = {
  'day begun': 'proposal too late',
  'unknown workout': 'workout not found',
  'no season plan': 'workout not found',
  'no availability': 'no availability',
  'outside the plan': 'option not offered',
  'no changes': 'option not offered',
} as const satisfies Record<
  Exclude<
    Extract<ProposalDrafted, { status: 'not drafted' }>['reason'],
    'too large'
  >,
  SeasonPlanRefusal
>

// Postgres keeps a stored plan's keys in an order of its own, so two Workouts are compared by their sorted keys.
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, each: unknown) =>
    each !== null && typeof each === 'object' && !Array.isArray(each)
      ? Object.fromEntries(
          Object.entries(each).toSorted(([a], [b]) => (a < b ? -1 : 1))
        )
      : each
  )

/** A Workout Option the Athlete applied by hand on the phone, the Workouts named by their IDs. */
export interface HandChange {
  /** The change, made on the phone, which also names the Proposal that records it. */
  readonly changeId: string
  readonly workoutId: string
  readonly kind: OptionKind
  readonly date: string
  readonly swapWith: string | null
}

// Drafted and accepted in one step: the Athlete chose it and the engine checked it, so nothing waits.
const madeAtOnce = async (
  ports: ProposalPorts,
  id: string,
  changes: readonly WorkoutChange[],
  reasons: Parameters<typeof draftProposal>[1]['reasons']
): Promise<SeasonPlanAnswer> => {
  const drafted = await draftProposal(ports, { id, changes, reasons })
  if (drafted.status === 'rejected')
    return refused('change not made', whyPutBack(drafted.violations))
  if (drafted.status === 'not drafted')
    return refused(
      drafted.reason === 'day begun'
        ? 'proposal too late'
        : drafted.reason === 'unknown workout' ||
            drafted.reason === 'no season plan'
          ? 'workout not found'
          : drafted.reason === 'no availability'
            ? 'no availability'
            : 'change not made'
    )
  return approveProposal(ports, id)
}

/**
 * Applies a Workout Option the Athlete chose by hand, at once, with no
 * Proposal to accept: the Training Engine drafts it again under their inputs
 * as they are now, and it is made only if it still breaks no rule. It is
 * kept as a Proposal accepted as it was drafted, its reason marked as the
 * Athlete's own, so the plan's history of changes stays whole. One the plan
 * as it is now refuses is answered with the rule it breaks, so the phone
 * puts it back and says why. `idOf` gives a Workout's ID from its key.
 */
export const applyWorkoutOption = async (
  ports: ProposalPorts,
  idOf: (key: string) => string,
  chosen: HandChange
): Promise<SeasonPlanAnswer> => {
  await ports.seasonPlans.lock()
  // Its Version may since have moved the Workout, so a repeat finds what it made first.
  if ((await ports.proposals.find(chosen.changeId)) !== null) return ACCEPTED
  const current = await ports.seasonPlans.current()
  const keyed = current === null ? [] : keyedWorkoutsOf(current.plan)
  const found = keyed.find(({ key }) => idOf(key) === chosen.workoutId)
  if (current === null || found === undefined)
    return refused('workout not found')
  const today = await todayOf(ports)
  if (found.workout.date < today.date) return refused('proposal too late')
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null) return refused('no availability')
  const keyOf = new Map(keyed.map(({ key, workout }) => [workout, key]))
  const idOfWorkout = (w: Workout) => {
    const key = keyOf.get(w)
    return key === undefined ? null : idOf(key)
  }
  const option = optionsMaker(
    input,
    current.plan,
    today.date,
    endOfNextWeek(today.date)
  )(found.workout).find(
    ({ kind, changes }) =>
      // A share named as a move, or the other way round, after the day it lands on changed, is the same change.
      (kind === chosen.kind ||
        (kind === 'move' && chosen.kind === 'share') ||
        (kind === 'share' && chosen.kind === 'move')) &&
      changes[0]?.to.date === chosen.date &&
      (changes[1] === undefined ? null : idOfWorkout(changes[1].from)) ===
        chosen.swapWith
  )
  if (option === undefined) return refused('change not made')
  if (option.violations.length > 0)
    return refused('change not made', whyPutBack(option.violations))
  return madeAtOnce(
    ports,
    chosen.changeId,
    [...option.changes, ...option.buildsBack].map(({ from, to }) => ({
      before: keyOf.get(from) ?? null,
      after: to,
    })),
    [
      {
        ...option.reason,
        params: { ...option.reason.params, ...BY_HAND },
      },
    ]
  )
}

/**
 * Undoes a change the Athlete made by hand: puts back each Workout it
 * changed as it was, checked by the Training Engine like any change, and
 * kept the same way, as the Athlete's own. It is refused once the plan no
 * longer holds a Workout as that change left it, such as after a Draft was
 * accepted, since there is then nothing of it to put back.
 */
export const undoWorkoutChange = async (
  ports: ProposalPorts,
  { id, changeId }: { readonly id: string; readonly changeId: string }
): Promise<SeasonPlanAnswer> => {
  const { seasonPlans, proposals } = ports
  await seasonPlans.lock()
  if ((await proposals.find(id)) !== null) return ACCEPTED
  const change = await proposals.find(changeId)
  if (
    change === null ||
    change.answer !== 'approved' ||
    !isByHand(change.reasons)
  )
    return refused('change not undone')
  const [base, current] = await Promise.all([
    seasonPlans.find(change.draftedAgainstId),
    seasonPlans.current(),
  ])
  if (base === null || current === null) return refused('change not undone')
  // The keys its Workouts took in the Version it made, from any day before it, which only matters for the checks it skips.
  const made = applyChanges(base.plan, change.changes, {
    date: '0000-01-01',
    done: false,
  })
  if (typeof made === 'string') return refused('change not undone')
  const was = new Map(
    keyedWorkoutsOf(base.plan).map(({ key, workout }) => [key, workout])
  )
  const madeByKey = new Map(
    keyedWorkoutsOf(made.plan).map(({ key, workout }) => [key, workout])
  )
  const now = new Map(
    keyedWorkoutsOf(current.plan).map(({ key, workout }) => [key, workout])
  )
  const same = (a: Workout | undefined, b: Workout | undefined) =>
    a !== undefined && b !== undefined && canonical(a) === canonical(b)
  const back: WorkoutChange[] = []
  for (const [at, { before }] of change.changes.entries()) {
    const key = made.keys[at]
    if (key === null || key === undefined) return refused('change not undone')
    if (!same(now.get(key), madeByKey.get(key)))
      return refused('change not undone')
    const original = before === null ? undefined : was.get(before)
    back.push({ before: key, after: original ?? null })
  }
  return madeAtOnce(
    ports,
    id,
    back,
    change.reasons.map((each) => ({
      ...each,
      params: { ...each.params, undone: changeId },
    }))
  )
}
