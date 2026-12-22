import { v5 as uuidv5 } from 'uuid'

import { withoutDay } from '@/domain/contexts/athletes'
import {
  addDays,
  keepsTodayNoHarder,
  type PlanInput,
  type Reason,
  type SeasonPlan,
  type Week,
  weekReasonsAfterChange,
  type Workout,
} from '@/domain/engine'

import {
  daysCovered,
  type KeyedWorkout,
  keyedWorkoutsOf,
  counterOf,
  placeOf,
} from './workouts'

/** One Workout a Proposal adds, removes, moves or changes. */
export interface WorkoutChange {
  /** The key of the Workout it changes in the Version drafted against, or null for one it adds. */
  readonly before: string | null
  /** The Workout as it will be, or null for one it removes. */
  readonly after: Workout | null
}

/**
 * A change to part of the Season Plan that waits for the Athlete's approval.
 * It names the Version it was drafted against, and approving it makes the
 * next Version: that one's plan with exactly these changes.
 */
export interface Proposal {
  readonly id: string
  readonly draftedAgainstId: string
  /** The Training Engine that checked the changes. */
  readonly engineVersion: string
  /** What the Training Engine checked the changes against: the Athlete's inputs as they were when it was drafted. */
  readonly input: PlanInput
  readonly changes: readonly WorkoutChange[]
  /** Why it is proposed, as the engine's reason codes, which the app words. */
  readonly reasons: readonly Reason[]
  readonly draftedAt: Date
}

/** The Availability hours a Week a Proposal raises, `from` the Athlete's and `to` those approving it sets, or null for one that changes Workouts only. */
export const hoursRaised = (
  reasons: readonly Reason[]
): { readonly from: number; readonly to: number } | null => {
  const raise = reasons.find(({ code }) => code === 'more-availability')
  return raise === undefined
    ? null
    : { from: Number(raise.params.from), to: Number(raise.params.to) }
}

/** Each day a Proposal takes out of an Interruption, as its `out-of-interruption` reasons name them. */
export const daysOutOf = (
  reasons: readonly Reason[]
): { readonly interruption: string; readonly day: string }[] =>
  reasons.flatMap(({ code, params }) =>
    code === 'out-of-interruption'
      ? [{ interruption: String(params.interruption), day: String(params.day) }]
      : []
  )

/** The reasons for taking a day out of every Interruption that covers it, once the Athlete said they can train on it. */
export const outOfInterruptions = (input: PlanInput, day: string): Reason[] =>
  input.interruptions
    .filter(
      ({ startsOn, endsOn }) =>
        startsOn <= day && (endsOn === null || day <= endsOn)
    )
    .map(({ id }) => ({
      code: 'out-of-interruption',
      params: { interruption: id, day },
    }))

// Fixed, so the same Proposal always splits an Interruption into the same later part.
const SPLIT_NAMESPACE = '3c9e7a1d-58b2-4f06-9d4e-2a7b6c1f8e05'

/** The ID of the later part of an Interruption a Proposal splits by taking a day out of its middle. */
export const splitIdOf = (proposalId: string, interruptionId: string): string =>
  uuidv5(`${proposalId}:${interruptionId}`, SPLIT_NAMESPACE)

/**
 * The input with each day a Proposal takes out of an Interruption taken out,
 * as approving it does; a day already out leaves nothing to take out.
 */
export const withDaysOut = (
  input: PlanInput,
  { id, reasons }: Pick<Proposal, 'id' | 'reasons'>
): PlanInput => {
  const out = daysOutOf(reasons)
  if (out.length === 0) return input
  return {
    ...input,
    interruptions: out.reduce(
      (all, { interruption, day }) =>
        all.flatMap((each) =>
          each.id === interruption
            ? withoutDay(each, day, splitIdOf(id, interruption))
            : [each]
        ),
      input.interruptions
    ),
  }
}

/**
 * The inputs a Proposal's changes are checked under: the Athlete's as they
 * are now, with the hours it raises their Availability to and each day it
 * takes out of an Interruption, since approving it makes both; null once
 * the Athlete's own hours moved from those it raises.
 */
export const inputUnder = (
  input: PlanInput,
  proposal: Pick<Proposal, 'id' | 'reasons'>
): PlanInput | null => {
  const raised = hoursRaised(proposal.reasons)
  if (raised !== null && input.availability.hoursPerWeek !== raised.from)
    return null
  const out = withDaysOut(input, proposal)
  return raised === null
    ? out
    : {
        ...out,
        availability: { ...out.availability, hoursPerWeek: raised.to },
      }
}

/** A Proposal is withdrawn when what it answers changed before the Athlete did, such as a Workout no longer missed. */
export type ProposalAnswer = 'approved' | 'declined' | 'withdrawn'

/** Why changes cannot be made to a plan. */
export type UnfitChange =
  | 'no changes'
  | 'unknown workout'
  | 'outside the plan'
  | 'day begun'

const inWeek = (week: Week, date: string): boolean => {
  return week.startsOn <= date && date <= addDays(week.startsOn, 6)
}

// A Week's own Training Load leaves Goal Events and mobility out.
const loadOf = (w: Workout) =>
  w.kind === 'goal-event' || w.kind === 'mobility' ? 0 : w.trainingLoad
const minutesOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.minutes)
const sum = (workouts: readonly Workout[], of: (w: Workout) => number) =>
  workouts.reduce((total, w) => total + of(w), 0)

// The Workout named by `key` whatever key it came with, so a draft can never claim another's place.
const withKey = (w: Workout, key: string | undefined): Workout => {
  if (w.kind === 'goal-event' || w.key === key) return w
  const { key: _given, ...rest } = w
  return key === undefined ? rest : { ...rest, key }
}

/** The Athlete's today, and whether an Activity already stood in for one of its Workouts. */
export interface Today {
  readonly date: string
  readonly done: boolean
}

/** A plan with changes made, and the key each change's Workout has in it, null for one removed. */
export interface Changed {
  readonly plan: SeasonPlan
  readonly keys: readonly (string | null)[]
}

/**
 * The plan with the changes made, on days after `today` to its last, and
 * on today too while nothing today is done, as long as the engine's
 * `keepsTodayNoHarder` holds, such as today's Workout moved to a later day
 * or eased in place: each
 * Workout a change names taken out, one changed on its own day put back in
 * its place, each other new one put into its Week after that day's others,
 * and each Week's Training Load and minutes moved by what it lost and gained,
 * and its reasons kept only where they still hold.
 * Every Workout on a day a change touched keeps the key it had, and a new one
 * takes a place after every place its day ever used, so no Workout takes the
 * ID of another, nor of one just removed.
 */
export const applyChanges = (
  plan: SeasonPlan,
  changes: readonly WorkoutChange[],
  today: Today
): Changed | UnfitChange => {
  if (
    changes.length === 0 ||
    changes.some(({ before, after }) => before === null && after === null)
  )
    return 'no changes'
  const keyed = keyedWorkoutsOf(plan)
  const byKey = new Map(keyed.map((k) => [k.key, k.workout]))
  const keyOf = new Map(keyed.map((k) => [k.workout, k.key]))
  const removed = new Set<Workout>()
  const inPlace = new Map<Workout, Workout>()
  const added: Workout[] = []
  const keys: (string | null)[] = []
  const used = new Set(keyed.map((k) => k.key))
  // After the highest place its day used, so a new Workout never takes a freed one.
  const nextKey = (w: Workout): string => {
    if (w.kind === 'goal-event') return `${w.date}/race-${w.goalEventId}`
    const counter = counterOf(w)
    const places = [...used].flatMap((key) => placeOf(key, counter) ?? [])
    const key = `${counter}${Math.max(-1, ...places) + 1}`
    used.add(key)
    return key
  }
  for (const change of changes) {
    const from = change.before === null ? undefined : byKey.get(change.before)
    if (change.before !== null && (from === undefined || removed.has(from)))
      return 'unknown workout'
    if (from !== undefined) removed.add(from)
    if (change.after === null) keys.push(null)
    else if (from !== undefined && change.after.date === from.date) {
      inPlace.set(from, withKey(change.after, change.before ?? undefined))
      keys.push(change.before)
    } else {
      const key = nextKey(change.after)
      added.push(withKey(change.after, key))
      keys.push(key)
    }
  }
  const { from, until } = daysCovered(plan)
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  // Today's Workout may already be done and matched, so today counts as begun once something today is.
  const begun = (day: string) =>
    day < today.date || (day === today.date && today.done)
  if ([...removed, ...added].some((w) => begun(w.date))) return 'day begun'
  // A day nothing is done on yet may only get easier, by the engine's own rule.
  if (
    !keepsTodayNoHarder(
      plan,
      changes.map(({ before, after }) => ({
        from: before === null ? null : (byKey.get(before) ?? null),
        to: after,
      })),
      today.date
    )
  )
    return 'day begun'
  if (
    added.some(
      (w) =>
        w.date < from ||
        w.date > until ||
        !weeks.some((week) => inWeek(week, w.date))
    )
  )
    return 'outside the plan'
  const touched = new Set([...removed, ...added].map((w) => w.date))
  // Named by the key it had, so a change never renumbers the rest of its day.
  const kept = (w: Workout): Workout =>
    touched.has(w.date) ? withKey(w, keyOf.get(w)) : w
  const changed: SeasonPlan = {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.map((week) => {
        const lost = week.workouts.filter((w) => removed.has(w))
        const back = lost.flatMap((w) => {
          const put = inPlace.get(w)
          return put === undefined ? [] : [put]
        })
        const gained = added.filter((w) => inWeek(week, w.date))
        if (lost.length === 0 && gained.length === 0) return week
        const workouts = week.workouts.flatMap((w) => {
          const put = inPlace.get(w)
          if (put !== undefined) return [put]
          return removed.has(w) ? [] : [kept(w)]
        })
        return {
          ...week,
          reasons: weekReasonsAfterChange(week.reasons),
          // Stable, so a day's Workouts keep their order.
          workouts: [...workouts, ...gained].toSorted((a, b) =>
            a.date < b.date ? -1 : a.date > b.date ? 1 : 0
          ),
          trainingLoad:
            week.trainingLoad -
            sum(lost, loadOf) +
            sum([...back, ...gained], loadOf),
          minutes:
            week.minutes -
            sum(lost, minutesOf) +
            sum([...back, ...gained], minutesOf),
        }
      }),
    })),
  }
  return { plan: changed, keys }
}

/** Each change with the Workout it will be in the plan it makes, so the app can show it before and after. */
export const keyedChangesOf = (
  { plan, keys }: Changed,
  changes: readonly WorkoutChange[]
): {
  readonly before: string | null
  readonly after: KeyedWorkout | null
}[] => {
  const byKey = new Map(keyedWorkoutsOf(plan).map((k) => [k.key, k]))
  return changes.map(({ before }, i) => {
    const key = keys[i]
    return { before, after: key == null ? null : (byKey.get(key) ?? null) }
  })
}

// The contract's caps, so one Proposal can never stop the phone's Updates.
/** The most Proposals an Update carries, oldest first. */
export const MOST_WAITING = 20
const MOST_CHANGES = 100
const MOST_REASONS = 20
const LONGEST_WORD = 64

/** Whether a Proposal holds more than an Update may carry to the phone. */
export const tooLarge = (
  changes: readonly WorkoutChange[],
  reasons: readonly Reason[]
): boolean =>
  changes.length > MOST_CHANGES ||
  reasons.length > MOST_REASONS ||
  reasons.some(
    ({ code, params }) =>
      code.length > LONGEST_WORD ||
      Object.entries(params).some(
        ([name, value]) =>
          name.length > LONGEST_WORD || String(value).length > LONGEST_WORD
      )
  )

// Fixed, so approving the same Proposal always names the same Version.
const VERSION_NAMESPACE = '5f0c3a52-2d7e-4b8e-9a61-7c1e4d2b9f30'

/** The ID of the Version approving a Proposal makes. */
export const versionIdOf = (proposalId: string): string =>
  uuidv5(proposalId, VERSION_NAMESPACE)

// Fixed, so approving the same Proposal always names the same new Draft.
const DRAFT_NAMESPACE = '0b7d9e44-6a1f-4c3b-8e25-93f1d6a0c7e8'

/** The ID of the Draft approving a Proposal makes when the inputs moved on since the plan it changed. */
export const redraftIdOf = (proposalId: string): string =>
  uuidv5(proposalId, DRAFT_NAMESPACE)

// Fixed, so an Athlete's day, Version and judgement always name the same easier day.
const EASIER_DAY_NAMESPACE = '8e4b2f61-3c7a-4d95-b1e0-5a9c6d2f7e13'

/** The ID of the Proposal easing an Athlete's day for Readiness, against one Version, under one judgement, after as many drafted that day. */
export const easierDayIdOf = (
  athleteId: string,
  day: string,
  versionId: string,
  judgement: string,
  drafted: number
): string =>
  uuidv5(
    `${athleteId}:${day}:${versionId}:${judgement}:${drafted}`,
    EASIER_DAY_NAMESPACE
  )

// Fixed, so an Athlete's two Weeks always name the same offer of more Availability.
const MORE_AVAILABILITY_NAMESPACE = '6d2a9c47-1e83-4b5f-a0c6-8f3e7b1d5a92'

/** The ID of the Proposal offering more Availability after the two Weeks up to the one starting on `weekOf`. */
export const moreAvailabilityIdOf = (
  athleteId: string,
  weekOf: string
): string => uuidv5(`${athleteId}:${weekOf}`, MORE_AVAILABILITY_NAMESPACE)

// Fixed, so an Athlete's Sport, Version and day always name the same Threshold Test.
const THRESHOLD_TEST_NAMESPACE = '3f9c1b72-5e4d-4a86-9b0e-2c7d8a6f1e54'

/** The ID of the Proposal offering a Threshold Test of a Sport, against one Version, on the day it is offered. Offered again after another approval it is a new one and notifies again, which is rare and comes just after the Athlete used the app to approve. */
export const thresholdTestIdOf = (
  athleteId: string,
  sport: string,
  versionId: string,
  day: string
): string =>
  uuidv5(`${athleteId}:${sport}:${versionId}:${day}`, THRESHOLD_TEST_NAMESPACE)
