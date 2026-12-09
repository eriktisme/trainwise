import { v5 as uuidv5 } from 'uuid'

import type {
  PlanInput,
  Reason,
  SeasonPlan,
  Week,
  Workout,
} from '@/domain/engine'

import { type KeyedWorkout, keyedWorkoutsOf } from './workouts'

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
  readonly engineVersion: string
  /** What the Training Engine checked the changes against. */
  readonly input: PlanInput
  readonly changes: readonly WorkoutChange[]
  /** Why it is proposed, as the engine's reason codes, which the app words. */
  readonly reasons: readonly Reason[]
  readonly draftedAt: Date
}

export type ProposalAnswer = 'approved' | 'declined'

/** Why changes cannot be made to a plan. */
export type UnfitChange = 'no changes' | 'unknown workout' | 'outside the plan'

const inWeek = (week: Week, date: string): boolean => {
  const last = new Date(Date.parse(`${week.startsOn}T00:00:00Z`) + 6 * 864e5)
  return week.startsOn <= date && date <= last.toISOString().slice(0, 10)
}

const loadOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.trainingLoad)
const minutesOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.minutes)
const sum = (workouts: readonly Workout[], of: (w: Workout) => number) =>
  workouts.reduce((total, w) => total + of(w), 0)

/**
 * The plan with the changes made: each Workout a change names taken out, each
 * new one put into its Week after that day's others, and each Week's Training
 * Load and minutes moved by what it lost and gained.
 */
export const applyChanges = (
  plan: SeasonPlan,
  changes: readonly WorkoutChange[]
): SeasonPlan | UnfitChange => {
  if (changes.some(({ before, after }) => before === null && after === null))
    return 'no changes'
  if (changes.length === 0) return 'no changes'
  const byKey = new Map(keyedWorkoutsOf(plan).map((k) => [k.key, k.workout]))
  const removed = new Set<Workout>()
  for (const { before } of changes) {
    if (before === null) continue
    const workout = byKey.get(before)
    if (workout === undefined || removed.has(workout)) return 'unknown workout'
    removed.add(workout)
  }
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  const added = changes.flatMap(({ after }) => (after === null ? [] : [after]))
  if (
    added.some(
      (w) =>
        w.date < plan.startsOn || !weeks.some((week) => inWeek(week, w.date))
    )
  )
    return 'outside the plan'
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.map((week) => {
        const lost = week.workouts.filter((w) => removed.has(w))
        const gained = added.filter((w) => inWeek(week, w.date))
        if (lost.length === 0 && gained.length === 0) return week
        const kept = week.workouts.filter((w) => !removed.has(w))
        return {
          ...week,
          // Stable, so a day's Workouts keep their order and their keys.
          workouts: [...kept, ...gained].toSorted((a, b) =>
            a.date < b.date ? -1 : a.date > b.date ? 1 : 0
          ),
          trainingLoad:
            week.trainingLoad - sum(lost, loadOf) + sum(gained, loadOf),
          minutes: week.minutes - sum(lost, minutesOf) + sum(gained, minutesOf),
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
    after: keyed.find(({ workout }) => workout === after) ?? null,
  }))
}

// Fixed, so approving the same Proposal always names the same Version.
const VERSION_NAMESPACE = '5f0c3a52-2d7e-4b8e-9a61-7c1e4d2b9f30'

/** The ID of the Version approving a Proposal makes. */
export const versionIdOf = (proposalId: string): string =>
  uuidv5(proposalId, VERSION_NAMESPACE)
