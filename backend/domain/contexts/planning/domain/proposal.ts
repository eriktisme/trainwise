import { v5 as uuidv5 } from 'uuid'

import type {
  PlanInput,
  Reason,
  SeasonPlan,
  Week,
  Workout,
} from '@/domain/engine'

import { daysCovered, type KeyedWorkout, keyedWorkoutsOf } from './workouts'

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

export type ProposalAnswer = 'approved' | 'declined'

/** Why changes cannot be made to a plan. */
export type UnfitChange =
  | 'no changes'
  | 'unknown workout'
  | 'outside the plan'
  | 'in the past'

const inWeek = (week: Week, date: string): boolean => {
  const last = new Date(Date.parse(`${week.startsOn}T00:00:00Z`) + 6 * 864e5)
  return week.startsOn <= date && date <= last.toISOString().slice(0, 10)
}

const loadOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.trainingLoad)
const minutesOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.minutes)
const sum = (workouts: readonly Workout[], of: (w: Workout) => number) =>
  workouts.reduce((total, w) => total + of(w), 0)

// The Workout named by `key` whatever key it came with, so a draft can never claim another's place.
const withKey = (w: Workout, key: string | undefined): Workout => {
  if (w.kind === 'goal-event' || w.key === key) return w
  const { key: _given, ...rest } = w
  return key === undefined ? rest : { ...rest, key }
}

/**
 * The plan with the changes made, on days from `today` to its last: each
 * Workout a change names taken out, one changed on its own day put back in
 * its place, each other new one put into its Week after that day's others,
 * and each Week's Training Load and minutes moved by what it lost and gained.
 * Every untouched Workout on a day a change took one from keeps its key.
 */
export const applyChanges = (
  plan: SeasonPlan,
  changes: readonly WorkoutChange[],
  today: string
): SeasonPlan | UnfitChange => {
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
  for (const change of changes) {
    const from = change.before === null ? undefined : byKey.get(change.before)
    if (change.before !== null && (from === undefined || removed.has(from)))
      return 'unknown workout'
    if (from !== undefined) removed.add(from)
    if (from !== undefined && change.after?.date === from.date)
      inPlace.set(from, withKey(change.after, change.before ?? undefined))
    else if (change.after !== null) added.push(withKey(change.after, undefined))
  }
  const { from, until } = daysCovered(plan)
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  const days = [...removed, ...added].map((w) => w.date)
  if (days.some((day) => day < today)) return 'in the past'
  if (
    added.some(
      (w) =>
        w.date < from ||
        w.date > until ||
        !weeks.some((week) => inWeek(week, w.date))
    )
  )
    return 'outside the plan'
  const touched = new Set([...removed].map((w) => w.date))
  // Named by the key it had, so taking one out never renumbers the rest of its day.
  const kept = (w: Workout): Workout =>
    touched.has(w.date) ? withKey(w, keyOf.get(w)) : w
  return {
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
}

/** Each change with the key its Workout will have in the plan it makes, so the app can show it before and after. */
export const keyedChangesOf = (
  changed: SeasonPlan,
  changes: readonly WorkoutChange[]
): {
  readonly before: string | null
  readonly after: KeyedWorkout | null
}[] => {
  const keyed = keyedWorkoutsOf(changed)
  return changes.map(({ before, after }) => ({
    before,
    after:
      keyed.find(
        ({ key, workout }) =>
          workout === after ||
          (after !== null && key === before && workout.date === after.date)
      ) ?? null,
  }))
}

// The contract's caps, so one Proposal can never stop the phone's Updates.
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
