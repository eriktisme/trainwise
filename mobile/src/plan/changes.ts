import type { InputChange, PlannedPhase, PlannedWorkout } from '@repo/contracts'

import { formatDay, formatDayOfYear, formatDays } from '@/format/format'

import {
  changesExercises,
  type ComparedPlan,
  compareExercises,
  exerciseChangeLines,
  type ListedWorkout,
  ownDroppedLine,
  planExerciseChanges,
  workoutsOf,
} from './compare-exercises'
import { dateOf, daysBetween } from './days'
import { phaseNames } from './season'

type Plan = ComparedPlan

const MOST = 5

const spanOf = (phase: PlannedPhase, today: Date) =>
  formatDays(dateOf(phase.startsOn), dateOf(phase.endsOn), today)

// A Workout but for its exercises, which only `compareExercises` can compare.
const workoutKey = (workout: PlannedWorkout, load = workout.trainingLoad) =>
  [
    workout.sport,
    workout.kind,
    workout.template,
    workout.minutes,
    load,
    workout.zone,
    workout.intervals?.repeats,
    workout.intervals?.minutes,
    workout.goalEventId,
  ].join('|')

const otherExercises = (was: ListedWorkout, now: ListedWorkout) =>
  changesExercises(compareExercises(was.exercises, now.exercises))

/** Whether a day keeps its Workouts, whatever happens to their exercises and the load those move. */
export const sameWorkouts = (
  was: readonly ListedWorkout[],
  now: readonly ListedWorkout[]
): boolean =>
  was.length === now.length &&
  now.every((workout, at) => {
    const before = was[at]
    if (before === undefined) return false
    const load = otherExercises(before, workout) ? 0 : undefined
    return workoutKey(before, load) === workoutKey(workout, load)
  })

/** Whether a day stays as it is, so it reads as changed only when what is done that day changes. */
export const sameDay = (
  was: readonly ListedWorkout[],
  now: readonly ListedWorkout[]
): boolean =>
  sameWorkouts(was, now) &&
  now.every((workout, at) => {
    const before = was[at]
    return before !== undefined && !otherExercises(before, workout)
  })

const byDay = (plan: Plan, today: string) => {
  const days = new Map<string, ListedWorkout[]>()
  for (const workout of workoutsOf(plan))
    if (workout.date >= today)
      days.set(workout.date, [...(days.get(workout.date) ?? []), workout])
  return days
}

/** The hours of a typical Week from today on, to the half hour, or undefined with none left. */
export const averageHours = (plan: Plan, today: string): number | undefined => {
  const weeks = plan.phases
    .flatMap((phase) => phase.weeks)
    .filter((week) => week.startsOn >= today)
  if (weeks.length === 0) return undefined
  const minutes = weeks.reduce((sum, week) => sum + week.minutes, 0)
  return Math.round(minutes / weeks.length / 30) / 2
}

export interface Named {
  readonly name: string
  readonly phase: PlannedPhase
}

export const named = (phases: readonly PlannedPhase[]): Named[] =>
  phaseNames(phases).flatMap((name, index) => {
    const phase = phases[index]
    return phase === undefined ? [] : [{ name, phase }]
  })

const overlapDays = (a: PlannedPhase, b: PlannedPhase): number => {
  const start = a.startsOn > b.startsOn ? a.startsOn : b.startsOn
  const end = a.endsOn < b.endsOn ? a.endsOn : b.endsOn
  return start > end ? 0 : daysBetween(start, end) + 1
}

/**
 * Pairs each Phase of the Draft with the one it replaces: the same kind on
 * the same days first, then the same kind it overlaps most. A Phase has no ID
 * and its name ("Build 2") moves when one is added in front, so neither will do.
 */
export const pairPhases = (
  before: readonly Named[],
  after: readonly Named[]
): Map<Named, Named> => {
  const pairs = new Map<Named, Named>()
  const free = new Set(before)
  const take = (each: Named, was: Named | undefined) => {
    if (was === undefined) return
    pairs.set(each, was)
    free.delete(was)
  }
  for (const each of after)
    take(
      each,
      [...free].find(
        ({ phase }) =>
          phase.kind === each.phase.kind &&
          phase.startsOn === each.phase.startsOn &&
          phase.endsOn === each.phase.endsOn
      )
    )
  for (const each of after) {
    if (pairs.has(each)) continue
    let best: Named | undefined
    let most = 0
    for (const was of free) {
      const days =
        was.phase.kind === each.phase.kind
          ? overlapDays(was.phase, each.phase)
          : 0
      if (days > most) {
        best = was
        most = days
      }
    }
    take(each, best)
  }
  return pairs
}

/** The days from today on whose Workouts the Draft changes, in order. */
export const changedDays = (
  current: Plan,
  draft: Plan,
  today: string,
  same: typeof sameWorkouts | typeof sameDay = sameDay
): string[] => {
  const oldDays = byDay(current, today)
  const newDays = byDay(draft, today)
  const changed = [...new Set([...oldDays.keys(), ...newDays.keys()])].filter(
    (day) => !same(oldDays.get(day) ?? [], newDays.get(day) ?? [])
  )
  changed.sort()
  return changed
}

const hoursText = (hours: number) =>
  `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`

// A mark on an exercise the plan never held changes nothing, so the Athlete is told not to look for it.
const sameLine = (made: readonly InputChange[]) =>
  made.length > 0 && made.every(({ kind }) => kind === 'exercises')
    ? 'Your plan stays the same. The exercises you like and avoid change none of your workouts.'
    : 'The same phases, workouts and exercises, made from your latest changes.'

/**
 * What a Draft changes from the current Season Plan, in a few lines the
 * Athlete reads before approving it: their own exercise changes it drops,
 * Phases added, dropped or moved, the hours of a typical Week ahead, the days
 * whose Workouts change and the exercises that do. `own` names the Workouts
 * holding the Athlete's own exercise changes.
 */
export const whatChanged = (
  current: Plan,
  draft: Plan & { readonly changes?: readonly InputChange[] },
  today: string,
  own?: ReadonlySet<string>
): string[] => {
  const now = dateOf(today)
  const exercises = planExerciseChanges(current, draft, today, own)
  const dropped = ownDroppedLine(exercises.ownDropped, today)
  const lines: string[] = dropped === undefined ? [] : [dropped]
  const before = named(current.phases)
  const after = named(draft.phases)
  const pairs = pairPhases(before, after)
  for (const each of after) {
    const was = pairs.get(each)
    if (was === undefined)
      lines.push(`Adds ${each.name}, ${spanOf(each.phase, now)}.`)
    else if (
      was.phase.startsOn !== each.phase.startsOn ||
      was.phase.endsOn !== each.phase.endsOn
    )
      lines.push(
        `${each.name} is now ${spanOf(each.phase, now)}, was ${spanOf(was.phase, now)}.`
      )
  }
  const kept = new Set(pairs.values())
  for (const each of before)
    if (!kept.has(each)) lines.push(`Drops ${each.name}.`)

  const hoursBefore = averageHours(current, today)
  const hoursAfter = averageHours(draft, today)
  if (
    hoursBefore !== undefined &&
    hoursAfter !== undefined &&
    hoursBefore !== hoursAfter
  )
    lines.push(
      // Rounded to the half hour, so 0 may still hold a few short Workouts.
      hoursAfter === 0
        ? `Little or no training in the weeks ahead, was ${hoursText(hoursBefore)} a week.`
        : `About ${hoursText(hoursAfter)} a week ahead, was ${hoursText(hoursBefore)}.`
    )

  const changed = changedDays(current, draft, today)
  const [first] = changed
  // Days where only exercises change are told by the exercises alone.
  if (
    first !== undefined &&
    changedDays(current, draft, today, sameWorkouts).length > 0
  )
    lines.push(
      changed.length === 1
        ? `The workouts on ${formatDay(dateOf(first), now)} change.`
        : `Workouts change on ${changed.length} days, from ${formatDayOfYear(dateOf(first), now)}.`
    )

  lines.push(...exerciseChangeLines(exercises.changes, today))

  if (lines.length === 0) return [sameLine(draft.changes ?? [])]
  return lines.length > MOST
    ? [
        ...lines.slice(0, MOST - 1),
        `And ${lines.length - MOST + 1} more changes.`,
      ]
    : lines
}
